import {
  app,
  BrowserWindow,
  dialog,
  Menu,
  WebContentsView,
  ipcMain,
  nativeTheme,
  protocol,
  session,
  shell,
} from 'electron';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BrowserState } from './browser-state.js';
import {
  discoverImportSources,
  parseBookmarkHtml,
  publicImportSource,
  readImportSource,
} from './importer.js';
import { JsonStore } from './json-store.js';
import {
  HOME_URL,
  SEARCH_ENGINES,
  SETTINGS_URL,
  isInternalUrl,
  isWebUrl,
  normalizeNavigableUrl,
  resolveUserInput,
  titleForUrl,
} from './navigation.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SRC_DIR = path.resolve(__dirname, '..');
const RENDERER_HTML = path.join(SRC_DIR, 'renderer', 'index.html');
const UI_PRELOAD = path.join(SRC_DIR, 'preload', 'ui-preload.cjs');
const INTERNAL_PRELOAD = path.join(SRC_DIR, 'preload', 'internal-preload.cjs');
const PAGES_DIR = path.join(SRC_DIR, 'pages');
const APP_ICON = path.join(SRC_DIR, '..', 'assets', 'icon.png');

app.setName('VNN Browser');
if (process.env.VNN_USER_DATA) {
  app.setPath('userData', path.resolve(process.env.VNN_USER_DATA));
}

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'vnn',
    privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true },
  },
]);

/** @type {BrowserWindow | null} */
let mainWindow = null;
/** @type {BrowserState | null} */
let browserState = null;
/** @type {JsonStore | null} */
let store = null;
/** @type {Map<string, WebContentsView>} */
const views = new Map();
/** @type {Map<number, string>} */
const webContentsToTab = new Map();
/** @type {Set<string>} */
const loadedTabs = new Set();
/** @type {Map<string, object>} */
const importCatalog = new Map();
/** @type {Map<string, string>} */
const pendingInternalSignals = new Map();

let contentBounds = { x: 0, y: 0, width: 0, height: 0 };
let overlayActive = false;
let pushTimer = null;
let saveTimer = null;

const DARK_BG = '#101218';
const LIGHT_BG = '#fbf7f7';
const DARK_CONTENT_BG = '#0d0f15';
const LIGHT_CONTENT_BG = '#fbf7f7';
const ALLOWED_PERMISSIONS = new Set(['fullscreen', 'clipboard-sanitized-write']);

const INTERNAL_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function isDarkTheme() {
  const theme = browserState?.settings.theme ?? 'system';
  return theme === 'dark' || (theme === 'system' && nativeTheme.shouldUseDarkColors);
}

function buildInternalSnapshot() {
  const snapshot = browserState.snapshot();
  return {
    settings: snapshot.settings,
    history: snapshot.history.slice(0, 80),
    bookmarks: snapshot.bookmarks,
    appName: 'VNN Browser',
    version: app.getVersion(),
    resolvedTheme: isDarkTheme() ? 'dark' : 'light',
    searchEngineLabels: Object.fromEntries(Object.entries(SEARCH_ENGINES).map(([id, engine]) => [id, engine.label])),
  };
}

function buildSnapshot() {
  const snapshot = browserState.snapshot();
  const activeView = views.get(snapshot.activeTabId);
  const navigation = activeView && !activeView.webContents.isDestroyed()
    ? {
        canGoBack: activeView.webContents.navigationHistory.canGoBack(),
        canGoForward: activeView.webContents.navigationHistory.canGoForward(),
        loaded: loadedTabs.has(snapshot.activeTabId),
      }
    : { canGoBack: false, canGoForward: false, loaded: false };

  return {
    ...snapshot,
    app: {
      name: 'VNN Browser',
      version: app.getVersion(),
      electron: process.versions.electron,
      chromium: process.versions.chrome,
      node: process.versions.node,
      resolvedTheme: isDarkTheme() ? 'dark' : 'light',
    },
    navigation,
    searchEngineLabels: Object.fromEntries(Object.entries(SEARCH_ENGINES).map(([id, engine]) => [id, engine.label])),
  };
}

function sendToUi(channel, ...args) {
  if (!mainWindow || mainWindow.isDestroyed() || mainWindow.webContents.isDestroyed()) return;
  mainWindow.webContents.send(channel, ...args);
}

function pushStateNow() {
  if (pushTimer) {
    clearTimeout(pushTimer);
    pushTimer = null;
  }
  sendToUi('state:changed', buildSnapshot());
}

function queuePush() {
  if (pushTimer) return;
  pushTimer = setTimeout(() => {
    pushTimer = null;
    pushStateNow();
  }, 25);
}

function broadcastInternalSnapshot() {
  const snapshot = buildInternalSnapshot();
  for (const view of views.values()) {
    if (view.webContents.isDestroyed()) continue;
    try {
      const internal = isInternalUrl(view.webContents.getURL());
      if (internal) view.webContents.send('internal:state-changed', snapshot);
    } catch {
      // A view can disappear between the check and the send; it is safe to skip.
    }
  }
}

function persistNow() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
  }
  if (!store || !browserState) return;
  try {
    store.save(browserState.toJSON());
  } catch (error) {
    console.error('[vnn] Falha ao salvar o estado local:', error);
  }
}

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    persistNow();
  }, 180);
}

function changed({ structure = false } = {}) {
  scheduleSave();
  if (structure) syncViews();
  queuePush();
}

function sendToast(message, tone = 'info') {
  sendToUi('ui:toast', { message, tone });
}

function applyNativeTheme() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  const dark = isDarkTheme();
  const chrome = dark ? DARK_BG : '#f4eded';
  const ink = dark ? '#f4e9eb' : '#2b2024';
  try {
    if (process.platform !== 'darwin' && typeof mainWindow.setTitleBarOverlay === 'function') {
      mainWindow.setTitleBarOverlay({ color: chrome, symbolColor: ink, height: 36 });
    }
  } catch {
    // Some Linux window managers don't implement title bar overlay colors.
  }
  try {
    mainWindow.setBackgroundColor(dark ? '#0d0f15' : '#f6eded');
  } catch {
    // Harmless visual fallback.
  }
  for (const view of views.values()) {
    if (view.webContents.isDestroyed()) continue;
    try {
      view.setBackgroundColor(dark ? DARK_CONTENT_BG : LIGHT_CONTENT_BG);
    } catch {
      // ignore
    }
  }
}

function internalFileForRequest(requestUrl) {
  let parsed;
  try {
    parsed = new URL(requestUrl);
  } catch {
    return null;
  }
  if (parsed.protocol !== 'vnn:' || !['start', 'settings'].includes(parsed.hostname)) return null;

  const allowedShared = new Map([
    ['/internal.css', 'internal.css'],
    ['/internal-common.js', 'internal-common.js'],
    ['/logo.svg', 'logo.svg'],
  ]);
  const pathname = parsed.pathname || '/';
  if (pathname === '/' || pathname === '') return path.join(PAGES_DIR, `${parsed.hostname}.html`);
  if (parsed.hostname === 'start' && pathname === '/start.js') return path.join(PAGES_DIR, 'start.js');
  if (parsed.hostname === 'settings' && pathname === '/settings.js') return path.join(PAGES_DIR, 'settings.js');
  const shared = allowedShared.get(pathname);
  return shared ? path.join(PAGES_DIR, shared) : null;
}

function registerInternalProtocol() {
  protocol.handle('vnn', async (request) => {
    const filePath = internalFileForRequest(request.url);
    if (!filePath) return new Response('Não encontrado', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    try {
      // Reading directly through Electron's patched fs also works inside app.asar,
      // where Chromium's network stack cannot open a raw file:// URL.
      const data = fs.readFileSync(filePath);
      const mime = INTERNAL_MIME[path.extname(filePath).toLowerCase()] ?? 'application/octet-stream';
      return new Response(data, {
        status: 200,
        headers: { 'content-type': mime, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
      });
    } catch (error) {
      if (error?.code !== 'ENOENT') console.error('[vnn] Falha ao servir página interna:', error);
      return new Response('Não encontrado', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
  });
}

function safeDownloadName(input) {
  const cleaned = String(input ?? '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_')
    .replace(/[. ]+$/g, '')
    .trim()
    .slice(0, 180);
  return cleaned || 'download';
}

function uniqueDownloadPath(directory, filename) {
  fs.mkdirSync(directory, { recursive: true });
  const safeName = safeDownloadName(filename);
  const extension = path.extname(safeName);
  const stem = path.basename(safeName, extension);
  let candidate = path.join(directory, safeName);
  let counter = 1;
  while (fs.existsSync(candidate)) {
    candidate = path.join(directory, `${stem} (${counter})${extension}`);
    counter += 1;
  }
  return candidate;
}

function loadTabUrl(tabId, url) {
  const view = views.get(tabId);
  const tab = browserState.data.tabs.find((item) => item.id === tabId);
  if (!view || !tab || view.webContents.isDestroyed()) return;
  const normalized = normalizeNavigableUrl(url);
  if (!normalized) return;
  loadedTabs.add(tabId);
  browserState.updateTab(tabId, { url: normalized, title: titleForUrl(normalized), favicon: '', loading: true });
  scheduleSave();
  queuePush();
  view.webContents.loadURL(normalized).catch((error) => {
    if (error?.code === 'ERR_ABORTED' || String(error?.message ?? '').includes('ERR_ABORTED')) return;
    const current = browserState.data.tabs.find((item) => item.id === tabId);
    if (!current) return;
    browserState.updateTab(tabId, { loading: false });
    queuePush();
  });
}

function createViewForTab(tab) {
  const view = new WebContentsView({
    webPreferences: {
      preload: INTERNAL_PRELOAD,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: true,
      webviewTag: false,
    },
  });
  const wc = view.webContents;
  webContentsToTab.set(wc.id, tab.id);
  views.set(tab.id, view);
  loadedTabs.delete(tab.id);
  mainWindow.contentView.addChildView(view);
  view.setBackgroundColor(isDarkTheme() ? DARK_CONTENT_BG : LIGHT_CONTENT_BG);
  wireViewEvents(wc, tab.id);
  return view;
}

function destroyView(tabId) {
  const view = views.get(tabId);
  if (!view) return;
  pendingInternalSignals.delete(tabId);
  views.delete(tabId);
  loadedTabs.delete(tabId);
  const wc = view.webContents;
  webContentsToTab.delete(wc.id);
  try {
    mainWindow?.contentView.removeChildView(view);
  } catch {
    // The window may already be tearing down.
  }
  try {
    if (!wc.isDestroyed()) wc.close({ waitForBeforeUnload: false });
  } catch {
    // Nothing else to clean if Chromium has already closed the contents.
  }
}

function wireViewEvents(wc, tabId) {
  wc.setWindowOpenHandler(({ url }) => {
    const normalized = normalizeNavigableUrl(url);
    if (normalized) {
      try {
        const tab = browserState.createTab({ url: normalized, workspaceId: browserState.data.activeWorkspaceId, active: true });
        changed({ structure: true });
        setTimeout(() => focusActiveView(), 0);
        return { action: 'deny' };
      } catch (error) {
        sendToast(error.message, 'error');
      }
    } else if (/^(?:mailto|tel):/i.test(url)) {
      shell.openExternal(url).catch(() => {});
    }
    return { action: 'deny' };
  });

  wc.on('will-navigate', (event, url) => {
    if (normalizeNavigableUrl(url)) return;
    event.preventDefault();
    if (/^(?:mailto|tel):/i.test(url)) shell.openExternal(url).catch(() => {});
  });

  wc.on('did-start-navigation', (_event, url, isInPlace, isMainFrame) => {
    if (!isMainFrame || isInPlace) return;
    const normalized = normalizeNavigableUrl(url);
    const tab = browserState.data.tabs.find((item) => item.id === tabId);
    if (!normalized || !tab || tab.url === normalized) return;
    browserState.updateTab(tabId, { url: normalized, title: titleForUrl(normalized), favicon: '', loading: true });
    scheduleSave();
    queuePush();
    const pendingSignal = pendingInternalSignals.get(tabId);
    if (pendingSignal && isInternalUrl(actualUrl) && !wc.isDestroyed()) {
      pendingInternalSignals.delete(tabId);
      wc.send(pendingSignal);
    }
  });

  wc.on('did-start-loading', () => {
    browserState.updateTab(tabId, { loading: true });
    scheduleSave();
    queuePush();
  });

  wc.on('did-stop-loading', () => {
    browserState.updateTab(tabId, { loading: false });
    scheduleSave();
    queuePush();
  });

  wc.on('did-navigate', (_event, url) => {
    const normalized = normalizeNavigableUrl(url);
    if (normalized) browserState.updateTab(tabId, { url: normalized });
    scheduleSave();
    queuePush();
  });

  wc.on('did-navigate-in-page', (_event, url, isMainFrame) => {
    if (!isMainFrame) return;
    const normalized = normalizeNavigableUrl(url);
    if (normalized) browserState.updateTab(tabId, { url: normalized });
    scheduleSave();
    queuePush();
  });

  wc.on('page-title-updated', (event, title) => {
    event.preventDefault();
    browserState.updateTab(tabId, { title });
    scheduleSave();
    queuePush();
  });

  wc.on('page-favicon-updated', (_event, favicons) => {
    if (!Array.isArray(favicons) || !favicons.length) return;
    browserState.updateTab(tabId, { favicon: favicons[0] });
    scheduleSave();
    queuePush();
  });

  wc.on('did-finish-load', () => {
    const tab = browserState.data.tabs.find((item) => item.id === tabId);
    if (!tab || wc.isDestroyed()) return;
    const actualUrl = normalizeNavigableUrl(wc.getURL()) ?? tab.url;
    const finalTitle = wc.getTitle() || titleForUrl(actualUrl);
    browserState.updateTab(tabId, { url: actualUrl, title: finalTitle, loading: false });
    if (browserState.data.activeTabId === tabId) {
      browserState.recordVisit({ url: actualUrl, title: finalTitle });
    }
    scheduleSave();
    queuePush();
  });

  wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3) return;
    const normalized = normalizeNavigableUrl(validatedURL);
    if (normalized) browserState.updateTab(tabId, { url: normalized });
    browserState.updateTab(tabId, { loading: false, title: 'Não foi possível carregar a página' });
    scheduleSave();
    queuePush();
    if (browserState.data.activeTabId === tabId) sendToast(`Falha ao carregar: ${errorDescription || 'erro de rede'}`, 'error');
  });

  wc.on('render-process-gone', (_event, details) => {
    if (details.reason === 'clean-exit') return;
    browserState.updateTab(tabId, { loading: false });
    scheduleSave();
    queuePush();
    if (browserState.data.activeTabId === tabId) sendToast('A página travou. Recarregue para tentar novamente.', 'error');
  });

  wc.on('before-input-event', (event, input) => handleShortcut(event, input));
}

function syncViews() {
  if (!mainWindow || mainWindow.isDestroyed() || !browserState) return;
  const workspaceId = browserState.data.activeWorkspaceId;
  const workspaceTabs = browserState.data.tabs.filter((tab) => tab.workspaceId === workspaceId);
  const workspaceIds = new Set(workspaceTabs.map((tab) => tab.id));

  // Only the active workspace keeps live renderers. Inactive workspaces remain
  // persisted as tabs and are created lazily when switched to.
  for (const tabId of [...views.keys()]) {
    if (!workspaceIds.has(tabId)) destroyView(tabId);
  }
  for (const tab of workspaceTabs) {
    if (!views.has(tab.id)) createViewForTab(tab);
  }

  const active = browserState.getActiveTab();
  let visibleTabs = [];
  if (active) {
    if (active.tileGroupId) {
      visibleTabs = workspaceTabs.filter((tab) => tab.tileGroupId === active.tileGroupId);
      if (!visibleTabs.some((tab) => tab.id === active.id)) visibleTabs.push(active);
    } else {
      visibleTabs = [active];
    }
  }
  const visibleIds = visibleTabs.map((tab) => tab.id);

  for (const tab of visibleTabs) {
    if (!loadedTabs.has(tab.id)) loadTabUrl(tab.id, tab.url);
  }

  const count = visibleTabs.length;
  const gap = 6;
  const usableWidth = Math.max(0, contentBounds.width - gap * Math.max(0, count - 1));
  const columnWidth = count > 0 ? Math.floor(usableWidth / count) : 0;

  for (const [tabId, view] of views) {
    const index = visibleIds.indexOf(tabId);
    const show = !overlayActive
      && index >= 0
      && columnWidth > 0
      && contentBounds.height > 0
      && !mainWindow.isMinimized();
    if (show) {
      view.setBounds({
        x: contentBounds.x + index * (columnWidth + gap),
        y: contentBounds.y,
        width: columnWidth,
        height: contentBounds.height,
      });
    }
    view.setVisible(show);
  }
}

function focusActiveView() {
  if (!browserState || !mainWindow) return;
  const activeId = browserState.data.activeTabId;
  const view = activeId ? views.get(activeId) : null;
  if (view && !view.webContents.isDestroyed()) view.webContents.focus();
}

function focusOmnibox() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.focus();
  sendToUi('ui:focus-omnibox');
}

function activeTabOrThrow() {
  const tab = browserState.getActiveTab();
  if (!tab) throw new Error('Nenhuma aba ativa.');
  return tab;
}

function navigateTabTo(tabId, rawUrl) {
  const tab = browserState.data.tabs.find((item) => item.id === tabId);
  if (!tab) throw new Error('Aba não encontrada.');
  const normalized = normalizeNavigableUrl(rawUrl);
  if (!normalized) throw new Error('Este endereço não pode ser aberto pelo VNN Browser.');
  if (!views.has(tabId)) {
    browserState.updateTab(tabId, { url: normalized, title: titleForUrl(normalized), favicon: '' });
    changed({ structure: true });
  } else {
    loadTabUrl(tabId, normalized);
  }
  return normalized;
}

function toggleBookmarkForActive() {
  const tab = activeTabOrThrow();
  const existing = browserState.data.bookmarks.find((bookmark) => bookmark.url === tab.url);
  if (existing) {
    browserState.removeBookmark(existing.id);
    changed();
    return { added: false, bookmark: existing };
  }
  const bookmark = browserState.addBookmark({ title: tab.title, url: tab.url });
  changed();
  return { added: true, bookmark };
}

function emptyImportCounts() {
  return { bookmarksAdded: 0, bookmarksSkipped: 0, historyAdded: 0, historyUpdated: 0, historySkipped: 0 };
}

function sumImportResults(results) {
  const totals = emptyImportCounts();
  for (const result of results) {
    for (const key of Object.keys(totals)) totals[key] += Number(result[key]) || 0;
  }
  return totals;
}

async function runImportForSources(payload = {}) {
  const sourceIds = Array.isArray(payload.sourceIds)
    ? [...new Set(payload.sourceIds.filter((value) => typeof value === 'string'))].slice(0, 50)
    : [];
  const includeBookmarks = payload.includeBookmarks !== false;
  const includeHistory = payload.includeHistory !== false;
  if (!sourceIds.length) throw new Error('Selecione pelo menos um perfil para importar.');
  if (!includeBookmarks && !includeHistory) throw new Error('Escolha favoritos, histórico ou ambos.');

  const results = [];
  let mutated = false;
  for (const sourceId of sourceIds) {
    const source = importCatalog.get(sourceId);
    if (!source) {
      results.push({ ...emptyImportCounts(), sourceId, label: 'Perfil não encontrado', warnings: ['Faça uma nova busca de navegadores e tente novamente.'] });
      continue;
    }
    const label = `${source.browserName} — ${source.profileName}`;
    try {
      const data = await readImportSource(source, { includeBookmarks, includeHistory });
      const applied = browserState.importData({ bookmarks: data.bookmarks, history: data.history });
      if (applied.bookmarksAdded || applied.historyAdded || applied.historyUpdated) mutated = true;
      results.push({ ...applied, sourceId, label, warnings: data.warnings });
    } catch (error) {
      results.push({ ...emptyImportCounts(), sourceId, label, warnings: [String(error?.message ?? error)] });
    }
  }
  const totals = sumImportResults(results);
  if (mutated) {
    changed();
    broadcastInternalSnapshot();
  }
  return { ok: true, cancelled: false, totals, results, importedAt: new Date().toISOString() };
}

async function importBookmarksFromHtmlFile() {
  if (!mainWindow || mainWindow.isDestroyed()) throw new Error('A janela principal não está disponível.');
  const selection = await dialog.showOpenDialog(mainWindow, {
    title: 'Importar favoritos de outro navegador',
    buttonLabel: 'Importar favoritos',
    properties: ['openFile'],
    filters: [{ name: 'Favoritos exportados (HTML)', extensions: ['html', 'htm'] }],
  });
  if (!selection || selection.canceled || !selection.filePaths?.length) return { ok: false, cancelled: true };
  const filePath = selection.filePaths[0];
  const stats = fs.statSync(filePath);
  if (!stats.isFile() || stats.size > 25_000_000) throw new Error('O arquivo precisa ser um HTML de até 25 MB.');
  const bookmarks = parseBookmarkHtml(fs.readFileSync(filePath, 'utf8'));
  const applied = browserState.importData({ bookmarks, history: [] });
  const totals = { ...emptyImportCounts(), ...applied };
  const warnings = [];
  if (!bookmarks.length) warnings.push('Nenhum favorito http(s) válido foi encontrado no arquivo HTML.');
  const results = [{ ...applied, sourceId: 'html-file', label: path.basename(filePath), warnings }];
  changed();
  broadcastInternalSnapshot();
  return { ok: true, cancelled: false, totals, results, importedAt: new Date().toISOString() };
}

function handleUiCommand(type, payload = {}) {
  switch (type) {
    case 'new-tab': {
      const tab = browserState.createTab({
        url: normalizeNavigableUrl(payload.url) ?? HOME_URL,
        workspaceId: browserState.data.activeWorkspaceId,
        active: true,
        pinned: payload.pinned === true,
      });
      changed({ structure: true });
      return { tabId: tab.id };
    }
    case 'activate-tab': {
      const tab = browserState.activateTab(payload.tabId);
      changed({ structure: true });
      if (payload.focus !== false) setTimeout(focusActiveView, 0);
      return { tabId: tab.id };
    }
    case 'close-tab': {
      const tabId = payload.tabId ?? browserState.data.activeTabId;
      const result = browserState.closeTab(tabId);
      changed({ structure: true });
      if (browserState.data.activeTabId !== tabId) setTimeout(focusActiveView, 0);
      return result;
    }
    case 'reopen-tab': {
      const restored = browserState.reopenClosedTab();
      if (!restored) return { restored: false };
      changed({ structure: true });
      setTimeout(focusActiveView, 0);
      return { restored: true, tabId: restored.id };
    }
    case 'cycle-tab': {
      const tab = browserState.cycleTab(Number(payload.direction) >= 0 ? 1 : -1);
      changed({ structure: true });
      setTimeout(focusActiveView, 0);
      return { tabId: tab?.id ?? null };
    }
    case 'navigate': {
      const tab = activeTabOrThrow();
      const url = resolveUserInput(payload.input, browserState.settings.searchEngine);
      navigateTabTo(tab.id, url);
      setTimeout(focusActiveView, 0);
      return { url };
    }
    case 'navigate-url': {
      const tab = activeTabOrThrow();
      let url = normalizeNavigableUrl(payload.url);
      if (!url) throw new Error('Endereço inválido.');
      if (payload.newTab) {
        const created = browserState.createTab({ url, workspaceId: browserState.data.activeWorkspaceId, active: true });
        changed({ structure: true });
        setTimeout(focusActiveView, 0);
        return { tabId: created.id, url };
      }
      url = navigateTabTo(tab.id, url);
      setTimeout(focusActiveView, 0);
      return { url };
    }
    case 'back':
    case 'forward': {
      const tab = activeTabOrThrow();
      const view = views.get(tab.id);
      if (view && !view.webContents.isDestroyed()) {
        const history = view.webContents.navigationHistory;
        if (type === 'back' && history.canGoBack()) history.goBack();
        if (type === 'forward' && history.canGoForward()) history.goForward();
        setTimeout(focusActiveView, 0);
      }
      return { ok: true };
    }
    case 'reload': {
      const tab = activeTabOrThrow();
      const view = views.get(tab.id);
      if (!view || view.webContents.isDestroyed()) return { ok: false };
      if (view.webContents.isLoading()) view.webContents.stop();
      else if (isInternalUrl(tab.url)) loadTabUrl(tab.id, tab.url);
      else view.webContents.reload();
      return { ok: true };
    }
    case 'stop': {
      const view = views.get(browserState.data.activeTabId);
      if (view && !view.webContents.isDestroyed()) view.webContents.stop();
      return { ok: true };
    }
    case 'home': {
      const tab = activeTabOrThrow();
      navigateTabTo(tab.id, HOME_URL);
      setTimeout(focusActiveView, 0);
      return { url: HOME_URL };
    }
    case 'open-settings': {
      let tab = browserState.getTabsForWorkspace().find((item) => item.url === SETTINGS_URL);
      if (tab) browserState.activateTab(tab.id);
      else tab = browserState.createTab({ url: SETTINGS_URL, workspaceId: browserState.data.activeWorkspaceId, active: true });
      changed({ structure: true });
      setTimeout(focusActiveView, 0);
      return { tabId: tab.id };
    }
    case 'open-import': {
      let tab = browserState.getTabsForWorkspace().find((item) => item.url === SETTINGS_URL);
      if (tab) browserState.activateTab(tab.id);
      else tab = browserState.createTab({ url: SETTINGS_URL, workspaceId: browserState.data.activeWorkspaceId, active: true });
      changed({ structure: true });
      const view = views.get(tab.id);
      const channel = 'internal:open-importer';
      if (view && !view.webContents.isDestroyed() && isInternalUrl(view.webContents.getURL()) && !view.webContents.isLoading()) {
        view.webContents.send(channel);
      } else {
        pendingInternalSignals.set(tab.id, channel);
      }
      setTimeout(focusActiveView, 0);
      return { tabId: tab.id };
    }
    case 'import-scan': {
      importCatalog.clear();
      const discovered = discoverImportSources();
      for (const source of discovered) importCatalog.set(source.id, source);
      return { sources: discovered.map(publicImportSource) };
    }
    case 'import-run': {
      return runImportForSources(payload);
    }
    case 'import-html': {
      return importBookmarksFromHtmlFile();
    }
    case 'toggle-bookmark': {
      const result = toggleBookmarkForActive();
      broadcastInternalSnapshot();
      return result;
    }
    case 'update-bookmark': {
      const bookmark = browserState.updateBookmark(payload.id, { title: payload.title, url: payload.url });
      changed();
      return bookmark;
    }
    case 'remove-bookmark': {
      const removed = browserState.removeBookmark(payload.id);
      changed();
      return { removed };
    }
    case 'update-settings': {
      browserState.updateSettings(payload.patch);
      applyNativeTheme();
      changed();
      broadcastInternalSnapshot();
      return browserState.settings;
    }
    case 'create-workspace': {
      const workspace = browserState.createWorkspace(payload.name, { activate: true });
      changed({ structure: true });
      setTimeout(focusActiveView, 0);
      return workspace;
    }
    case 'switch-workspace': {
      const workspace = browserState.switchWorkspace(payload.id);
      changed({ structure: true });
      setTimeout(focusActiveView, 0);
      return workspace;
    }
    case 'rename-workspace': {
      const workspace = browserState.renameWorkspace(payload.id, payload.name);
      changed();
      return workspace;
    }
    case 'delete-workspace': {
      const result = browserState.deleteWorkspace(payload.id);
      changed({ structure: true });
      return result;
    }
    case 'toggle-pin': {
      const tab = browserState.togglePin(payload.tabId ?? browserState.data.activeTabId);
      changed({ structure: true });
      return tab;
    }
    case 'create-stack': {
      const stack = browserState.createStack(payload.tabId ?? browserState.data.activeTabId, payload.name);
      changed({ structure: true });
      return stack;
    }
    case 'assign-stack': {
      const tab = browserState.assignTabToStack(payload.tabId, payload.stackId ?? null);
      changed({ structure: true });
      return tab;
    }
    case 'rename-stack': {
      const stack = browserState.renameStack(payload.stackId, payload.name);
      changed();
      return stack;
    }
    case 'delete-stack': {
      const result = browserState.deleteStack(payload.stackId);
      changed({ structure: true });
      return result;
    }
    case 'toggle-stack': {
      const stack = browserState.toggleStackCollapsed(payload.stackId);
      changed();
      return stack;
    }
    case 'toggle-split': {
      const result = browserState.toggleSplit(payload.tabId ?? browserState.data.activeTabId);
      if (result.reason === 'not-enough-tabs') return result;
      changed({ structure: true });
      setTimeout(focusActiveView, 0);
      return result;
    }
    case 'split-with': {
      const active = activeTabOrThrow();
      const result = browserState.splitWith(active.id, payload.tabId);
      changed({ structure: true });
      setTimeout(focusActiveView, 0);
      return result;
    }
    case 'add-note': {
      const note = browserState.saveNote(payload);
      changed();
      return note;
    }
    case 'delete-note': {
      const deleted = browserState.deleteNote(payload.id);
      changed();
      return { deleted };
    }
    case 'remove-history': {
      const removed = browserState.removeHistory(payload.id);
      changed();
      return { removed };
    }
    case 'clear-history': {
      browserState.clearHistory();
      changed();
      return { ok: true };
    }
    case 'add-reading': {
      const tab = activeTabOrThrow();
      const item = browserState.addReading({ title: tab.title, url: tab.url });
      changed();
      return item;
    }
    case 'remove-reading': {
      const removed = browserState.removeReading(payload.id);
      changed();
      return { removed };
    }
    case 'toggle-reading': {
      const item = browserState.toggleReading(payload.id);
      changed();
      return item;
    }
    case 'clear-downloads': {
      browserState.clearFinishedDownloads();
      changed();
      return { ok: true };
    }
    case 'open-download': {
      const item = browserState.data.downloads.find((entry) => entry.id === payload.id);
      if (!item?.path || !fs.existsSync(item.path)) throw new Error('Arquivo não encontrado no disco.');
      shell.showItemInFolder(item.path);
      return { ok: true };
    }
    case 'open-external': {
      const url = new URL(String(payload.url ?? ''));
      if (!['http:', 'https:'].includes(url.protocol)) throw new Error('Endereço externo não permitido.');
      shell.openExternal(url.href).catch(() => {});
      return { ok: true };
    }
    case 'devtools': {
      const view = views.get(browserState.data.activeTabId);
      if (view && !view.webContents.isDestroyed()) view.webContents.openDevTools({ mode: 'detach' });
      return { ok: true };
    }
    case 'toggle-fullscreen': {
      mainWindow.setFullScreen(!mainWindow.isFullScreen());
      return { fullScreen: mainWindow.isFullScreen() };
    }
    case 'focus-view': {
      focusActiveView();
      return { ok: true };
    }
    default:
      throw new Error(`Comando desconhecido: ${type}`);
  }
}

function handleShortcut(event, input) {
  if (input.type !== 'keyDown') return;
  const key = String(input.key ?? '').toLowerCase();
  const ctrl = input.control || input.meta;
  const shift = input.shift;
  const alt = input.alt;
  let handled = true;

  try {
    if (ctrl && !alt && !shift && key === 'l') {
      focusOmnibox();
      event.preventDefault();
    } else if (ctrl && !alt && !shift && key === 't') {
      handleUiCommand('new-tab', {});
      focusOmnibox();
      event.preventDefault();
    } else if (ctrl && !alt && shift && key === 't') {
      const result = handleUiCommand('reopen-tab', {});
      if (!result.restored) sendToast('Nenhuma aba fechada para reabrir.', 'info');
      event.preventDefault();
    } else if (ctrl && !alt && !shift && key === 'w') {
      handleUiCommand('close-tab', {});
      event.preventDefault();
    } else if (ctrl && !alt && key === 'tab') {
      handleUiCommand('cycle-tab', { direction: shift ? -1 : 1 });
      event.preventDefault();
    } else if (ctrl && !alt && !shift && key === 'd') {
      const result = toggleBookmarkForActive();
      sendToast(result.added ? 'Página adicionada aos favoritos.' : 'Página removida dos favoritos.', result.added ? 'success' : 'info');
      event.preventDefault();
    } else if (ctrl && !alt && !shift && key === 'k') {
      mainWindow.webContents.focus();
      sendToUi('ui:open-command-palette');
      event.preventDefault();
    } else if (ctrl && !alt && !shift && key === 'b') {
      mainWindow.webContents.focus();
      sendToUi('ui:toggle-panel', 'bookmarks');
      event.preventDefault();
    } else if (ctrl && !alt && !shift && key === 'h') {
      mainWindow.webContents.focus();
      sendToUi('ui:toggle-panel', 'history');
      event.preventDefault();
    } else if (ctrl && !alt && !shift && key === 'j') {
      mainWindow.webContents.focus();
      sendToUi('ui:toggle-panel', 'downloads');
      event.preventDefault();
    } else if (ctrl && !alt && !shift && key === ',') {
      handleUiCommand('open-settings', {});
      event.preventDefault();
    } else if ((ctrl && !alt && key === 'r') || (!ctrl && !alt && !shift && key === 'f5')) {
      handleUiCommand('reload', {});
      event.preventDefault();
    } else if (alt && !ctrl && key === 'arrowleft') {
      handleUiCommand('back', {});
      event.preventDefault();
    } else if (alt && !ctrl && key === 'arrowright') {
      handleUiCommand('forward', {});
      event.preventDefault();
    } else if (!ctrl && !alt && !shift && key === 'f11') {
      handleUiCommand('toggle-fullscreen', {});
      event.preventDefault();
    } else {
      handled = false;
    }
  } catch (error) {
    sendToast(error.message, 'error');
    event.preventDefault();
  }

  return handled;
}

function isUiSender(event) {
  return Boolean(mainWindow && !mainWindow.isDestroyed() && event.sender === mainWindow.webContents);
}

function isTrustedInternalSender(event) {
  try {
    return isInternalUrl(event.sender.getURL());
  } catch {
    return false;
  }
}

function registerIpcHandlers() {
  ipcMain.handle('ui:get-state', (event) => {
    if (!isUiSender(event)) throw new Error('Origem IPC não autorizada.');
    return buildSnapshot();
  });
  ipcMain.handle('ui:command', (event, message) => {
    if (!isUiSender(event)) throw new Error('Origem IPC não autorizada.');
    if (!message || typeof message.type !== 'string') throw new Error('Comando inválido.');
    return handleUiCommand(message.type, message.payload && typeof message.payload === 'object' ? message.payload : {});
  });
  ipcMain.on('ui:set-content-bounds', (event, bounds) => {
    if (!isUiSender(event) || !bounds || typeof bounds !== 'object') return;
    contentBounds = {
      x: Math.max(0, Math.round(Number(bounds.x) || 0)),
      y: Math.max(0, Math.round(Number(bounds.y) || 0)),
      width: Math.max(0, Math.round(Number(bounds.width) || 0)),
      height: Math.max(0, Math.round(Number(bounds.height) || 0)),
    };
    syncViews();
  });
  ipcMain.on('ui:set-overlay', (event, active) => {
    if (!isUiSender(event)) return;
    const next = Boolean(active);
    if (next === overlayActive) return;
    overlayActive = next;
    syncViews();
  });
  ipcMain.on('ui:open-external', (event, url) => {
    if (!isUiSender(event)) return;
    try {
      const parsed = new URL(String(url));
      if (['http:', 'https:'].includes(parsed.protocol)) shell.openExternal(parsed.href).catch(() => {});
    } catch {
      // ignore malformed link
    }
  });

  ipcMain.handle('internal:get-state', (event) => {
    if (!isTrustedInternalSender(event)) throw new Error('Origem interna não autorizada.');
    return buildInternalSnapshot();
  });
  ipcMain.handle('internal:update-settings', (event, patch) => {
    if (!isTrustedInternalSender(event)) throw new Error('Origem interna não autorizada.');
    return handleUiCommand('update-settings', { patch });
  });
  ipcMain.handle('internal:import-scan', (event) => {
    if (!isTrustedInternalSender(event)) throw new Error('Origem interna não autorizada.');
    return handleUiCommand('import-scan', {});
  });
  ipcMain.handle('internal:import-run', (event, payload) => {
    if (!isTrustedInternalSender(event)) throw new Error('Origem interna não autorizada.');
    return handleUiCommand('import-run', payload && typeof payload === 'object' ? payload : {});
  });
  ipcMain.handle('internal:import-html', (event) => {
    if (!isTrustedInternalSender(event)) throw new Error('Origem interna não autorizada.');
    return handleUiCommand('import-html', {});
  });
  ipcMain.on('internal:navigate', (event, input) => {
    if (!isTrustedInternalSender(event)) return;
    try {
      const tabId = webContentsToTab.get(event.sender.id);
      if (!tabId) return;
      const url = resolveUserInput(String(input ?? ''), browserState.settings.searchEngine);
      navigateTabTo(tabId, url);
      if (browserState.data.activeTabId === tabId) setTimeout(focusActiveView, 0);
    } catch (error) {
      sendToast(error.message, 'error');
    }
  });
}

function registerDownloadHandling() {
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    const allowed = ALLOWED_PERMISSIONS.has(permission);
    callback(allowed);
    if (!allowed) sendToast(`Permissão bloqueada por privacidade: ${permission}`, 'info');
  });
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => ALLOWED_PERMISSIONS.has(permission));

  session.defaultSession.on('will-download', (_event, item) => {
    const directory = process.env.VNN_DOWNLOAD_DIR ? path.resolve(process.env.VNN_DOWNLOAD_DIR) : app.getPath('downloads');
    const targetPath = uniqueDownloadPath(directory, item.getFilename());
    item.setSavePath(targetPath);
    const record = browserState.addDownload({
      filename: item.getFilename(),
      url: item.getURL(),
      path: targetPath,
      totalBytes: item.getTotalBytes(),
      state: 'progressing',
    });
    const downloadId = record.id;
    let lastPush = 0;

    item.on('updated', (_event, status) => {
      const now = Date.now();
      if (status === 'active' && now - lastPush < 160) return;
      lastPush = now;
      browserState.updateDownload(downloadId, {
        receivedBytes: item.getReceivedBytes(),
        totalBytes: item.getTotalBytes(),
        state: status === 'interrupted' ? 'interrupted' : 'progressing',
      });
      scheduleSave();
      queuePush();
    });

    item.once('done', (_event, status) => {
      const mapped = status === 'completed' ? 'completed' : status === 'cancelled' ? 'cancelled' : 'interrupted';
      browserState.updateDownload(downloadId, {
        state: mapped,
        receivedBytes: item.getReceivedBytes(),
        totalBytes: item.getTotalBytes(),
        path: targetPath,
      });
      scheduleSave();
      queuePush();
      if (mapped === 'completed') sendToast(`Download concluído: ${item.getFilename()}`, 'success');
      else sendToast(`Download ${mapped === 'cancelled' ? 'cancelado' : 'interrompido'}: ${item.getFilename()}`, 'info');
    });

    scheduleSave();
    queuePush();
  });
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1020,
    minHeight: 650,
    show: false,
    title: 'VNN Browser',
    icon: APP_ICON,
    backgroundColor: isDarkTheme() ? '#0d0f15' : '#f6eded',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    ...(process.platform !== 'darwin'
      ? {
          titleBarOverlay: {
            color: isDarkTheme() ? DARK_BG : '#f4eded',
            symbolColor: isDarkTheme() ? '#f4e9eb' : '#2b2024',
            height: 36,
          },
        }
      : {}),
    webPreferences: {
      preload: UI_PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      webviewTag: false,
    },
  });

  mainWindow.webContents.on('before-input-event', (event, input) => handleShortcut(event, input));
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    try {
      const parsed = new URL(url);
      if (['http:', 'https:'].includes(parsed.protocol)) {
        shell.openExternal(parsed.href).catch(() => {});
      }
    } catch {
      // ignore
    }
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (event) => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    event.preventDefault();
  });

  mainWindow.once('ready-to-show', () => {
    if (!process.env.VNN_HIDE_WINDOW) mainWindow.show();
    applyNativeTheme();
    syncViews();
    pushStateNow();
    broadcastInternalSnapshot();
  });
  mainWindow.on('resize', () => syncViews());
  mainWindow.on('restore', () => syncViews());
  mainWindow.on('maximize', () => syncViews());
  mainWindow.on('unmaximize', () => syncViews());
  mainWindow.on('closed', () => {
    for (const tabId of [...views.keys()]) destroyView(tabId);
    mainWindow = null;
  });

  mainWindow.loadFile(RENDERER_HTML);
}

async function start() {
  await app.whenReady();
  Menu.setApplicationMenu(null);
  registerInternalProtocol();
  const statePath = path.join(app.getPath('userData'), 'vnn-state.json');
  store = new JsonStore(statePath, { defaults: null });
  const saved = store.load();
  browserState = new BrowserState(saved);
  if (!saved) scheduleSave();
  registerIpcHandlers();
  registerDownloadHandling();
  nativeTheme.on('updated', () => {
    if (browserState?.settings.theme === 'system') {
      applyNativeTheme();
      queuePush();
      broadcastInternalSnapshot();
    }
  });
  createWindow();
}

app.whenReady().then(start).catch((error) => {
  console.error('[vnn] Falha ao iniciar:', error);
  app.exit(1);
});

app.on('before-quit', () => {
  persistNow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0 && browserState) createWindow();
});
