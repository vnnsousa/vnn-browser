import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { JSDOM, VirtualConsole } from 'jsdom';
import { BrowserState } from '../src/main/browser-state.js';
import { resolveUserInput, titleForUrl, normalizeNavigableUrl, SETTINGS_URL } from '../src/main/navigation.js';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
};

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor(predicate, message, timeout = 4000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await predicate()) return;
    await sleep(15);
  }
  throw new Error(`Timeout: ${message}`);
}

function serveProject() {
  return new Promise((resolve) => {
    const root = process.cwd();
    const server = http.createServer((request, response) => {
      const pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname);
      const filePath = path.resolve(root, `.${pathname}`);
      if (!filePath.startsWith(root + path.sep)) {
        response.writeHead(403);
        response.end();
        return;
      }
      import('node:fs').then(({ default: fs }) => {
        if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
          response.writeHead(404);
          response.end('not found');
          return;
        }
        response.writeHead(200, { 'content-type': MIME[path.extname(filePath)] ?? 'application/octet-stream' });
        response.end(fs.readFileSync(filePath));
      });
    });
    server.listen(0, '127.0.0.1', () => resolve({ server, origin: `http://127.0.0.1:${server.address().port}` }));
  });
}

function createHarness(win, browserState, spies) {
  let overlay = false;
  let navigation = { canGoBack: false, canGoForward: false, loaded: true };
  const stateListeners = [];
  const themeIsDark = () => browserState.settings.theme === 'dark' || (browserState.settings.theme === 'system' && true);
  const snapshot = () => ({
    ...browserState.snapshot(),
    app: {
      name: 'VNN Browser',
      version: '0.1.1',
      electron: 'test',
      chromium: 'test',
      node: process.versions.node,
      resolvedTheme: themeIsDark() ? 'dark' : 'light',
    },
    navigation,
    searchEngineLabels: { duckduckgo: 'DuckDuckGo', brave: 'Brave Search', google: 'Google', bing: 'Bing' },
  });
  const notify = () => {
    const next = snapshot();
    for (const listener of stateListeners) listener(next);
  };
  const active = () => browserState.getActiveTab();
  const command = async (type, payload = {}) => {
    switch (type) {
      case 'new-tab': {
        const tab = browserState.createTab({ url: payload.url ?? 'vnn://start/', workspaceId: browserState.data.activeWorkspaceId, active: true });
        notify();
        return { tabId: tab.id };
      }
      case 'activate-tab': {
        browserState.activateTab(payload.tabId);
        notify();
        return { tabId: payload.tabId };
      }
      case 'close-tab': {
        const result = browserState.closeTab(payload.tabId ?? browserState.data.activeTabId);
        notify();
        return result;
      }
      case 'navigate': {
        const url = resolveUserInput(payload.input, browserState.settings.searchEngine);
        browserState.updateTab(active().id, { url, title: titleForUrl(url), favicon: '' });
        navigation = { canGoBack: true, canGoForward: false, loaded: true };
        notify();
        return { url };
      }
      case 'navigate-url': {
        const url = normalizeNavigableUrl(payload.url);
        if (payload.newTab) {
          const tab = browserState.createTab({ url, workspaceId: browserState.data.activeWorkspaceId, active: true });
          notify();
          return { tabId: tab.id };
        }
        browserState.updateTab(active().id, { url, title: titleForUrl(url) });
        notify();
        return { url };
      }
      case 'toggle-bookmark': {
        const existing = browserState.data.bookmarks.find((bookmark) => bookmark.url === active().url);
        if (existing) {
          browserState.removeBookmark(existing.id);
          notify();
          return { added: false, bookmark: existing };
        }
        const bookmark = browserState.addBookmark({ title: active().title, url: active().url });
        notify();
        return { added: true, bookmark };
      }
      case 'update-bookmark': {
        const bookmark = browserState.updateBookmark(payload.id, { title: payload.title, url: payload.url });
        notify();
        return bookmark;
      }
      case 'remove-bookmark': {
        const removed = browserState.removeBookmark(payload.id);
        notify();
        return { removed };
      }
      case 'create-stack': {
        const stack = browserState.createStack(payload.tabId ?? active().id, payload.name);
        notify();
        return stack;
      }
      case 'assign-stack': {
        const tab = browserState.assignTabToStack(payload.tabId, payload.stackId ?? null);
        notify();
        return tab;
      }
      case 'toggle-stack': {
        const stack = browserState.toggleStackCollapsed(payload.stackId);
        notify();
        return stack;
      }
      case 'update-settings': {
        const settings = browserState.updateSettings(payload.patch);
        notify();
        return settings;
      }
      case 'create-workspace': {
        const workspace = browserState.createWorkspace(payload.name, { activate: true });
        notify();
        return workspace;
      }
      case 'switch-workspace': {
        const workspace = browserState.switchWorkspace(payload.id);
        notify();
        return workspace;
      }
      case 'rename-workspace': {
        const workspace = browserState.renameWorkspace(payload.id, payload.name);
        notify();
        return workspace;
      }
      case 'delete-workspace': {
        const result = browserState.deleteWorkspace(payload.id);
        notify();
        return result;
      }
      case 'open-settings': {
        let tab = browserState.getTabsForWorkspace().find((item) => item.url === SETTINGS_URL);
        if (tab) browserState.activateTab(tab.id);
        else tab = browserState.createTab({ url: SETTINGS_URL, workspaceId: browserState.data.activeWorkspaceId, active: true });
        notify();
        return { tabId: tab.id };
      }
      case 'add-note': {
        const note = browserState.saveNote(payload);
        notify();
        return note;
      }
      case 'delete-note': {
        const deleted = browserState.deleteNote(payload.id);
        notify();
        return { deleted };
      }
      case 'add-reading': {
        const item = browserState.addReading({ title: active().title, url: active().url });
        notify();
        return item;
      }
      case 'toggle-reading': {
        const item = browserState.toggleReading(payload.id);
        notify();
        return item;
      }
      case 'remove-reading': {
        const removed = browserState.removeReading(payload.id);
        notify();
        return { removed };
      }
      case 'clear-history': {
        browserState.clearHistory();
        notify();
        return { ok: true };
      }
      case 'remove-history': {
        const removed = browserState.removeHistory(payload.id);
        notify();
        return { removed };
      }
      case 'toggle-split': {
        const result = browserState.toggleSplit(payload.tabId ?? browserState.data.activeTabId);
        notify();
        return result;
      }
      case 'toggle-pin': {
        const tab = browserState.togglePin(payload.tabId ?? browserState.data.activeTabId);
        notify();
        return tab;
      }
      default:
        return { ok: true };
    }
  };

  win.vnnUI = {
    getState: async () => snapshot(),
    command,
    setContentBounds: (bounds) => { spies.bounds = bounds; },
    setOverlay: (value) => { overlay = Boolean(value); spies.overlay = overlay; },
    openExternal: (url) => { spies.external.push(url); },
    onState: (callback) => stateListeners.push(callback),
    onFocusOmnibox: (callback) => { spies.focusOmnibox = callback; },
    onOpenCommandPalette: (callback) => { spies.openPalette = callback; },
    onTogglePanel: (callback) => { spies.togglePanel = callback; },
    onToast: (callback) => { spies.toast = callback; },
  };
  return { snapshot };
}

test('interface principal renderiza e responde a interações do usuário', async () => {
  const { server, origin } = await serveProject();
  const virtualConsole = new VirtualConsole();
  const jsdomErrors = [];
  virtualConsole.on('jsdomError', (error) => {
    if (!String(error.message).includes('Could not parse CSS stylesheet')) jsdomErrors.push(error);
  });
  const state = new BrowserState();
  const spies = { external: [], bounds: null, overlay: false };
  let dom;
  try {
    dom = await JSDOM.fromURL(`${origin}/src/renderer/index.html`, {
      runScripts: 'dangerously',
      resources: 'usable',
      pretendToBeVisual: true,
      virtualConsole,
      beforeParse(window) {
        createHarness(window, state, spies);
        window.ResizeObserver = class {
          constructor(callback) { this.callback = callback; }
          observe() { this.callback([]); }
          unobserve() {}
          disconnect() {}
        };
        window.HTMLElement.prototype.scrollIntoView = function scrollIntoView() {};
        const originalRect = window.HTMLElement.prototype.getBoundingClientRect;
        window.HTMLElement.prototype.getBoundingClientRect = function getBoundingClientRect() {
          if (this.id === 'content-host') {
            const panel = window.document.querySelector('#panel-dock');
            const panelWidth = panel && !panel.hidden ? 336 : 0;
            const x = 326 + panelWidth;
            const width = 1114 - panelWidth;
            return { x, y: 122, left: x, top: 122, right: x + width, bottom: 900, width, height: 778, toJSON() { return this; } };
          }
          const rect = originalRect.call(this);
          return { x: rect.x, y: rect.y, left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom, width: rect.width || 200, height: rect.height || 100, toJSON() { return this; } };
        };
      },
    });
    const { window } = dom;
    const { document } = window;
    await new Promise((resolve) => window.addEventListener('load', resolve, { once: true }));
    await waitFor(() => document.querySelectorAll('#tab-list .tab-item').length === 1, 'estado inicial na lista de abas');
    assert.equal(jsdomErrors.length, 0, jsdomErrors.map((error) => error.message).join('\n'));

    assert.equal(document.querySelector('#tab-list .tab-title').textContent, 'Nova guia');
    assert.equal(document.querySelectorAll('#workspace-select option').length, 1);
    assert.equal(document.documentElement.dataset.theme, 'dark');
    assert.equal(document.querySelector('#omnibox').value, 'vnn://start/');
    assert.match(document.querySelector('#bookmarks-bar-items').textContent, /Salve páginas/);
    await waitFor(() => spies.bounds && spies.bounds.width === 1114, 'bounds da área de conteúdo enviados ao processo principal');
    assert.deepEqual({ ...spies.bounds }, { x: 326, y: 122, width: 1114, height: 778 });

    // New tab focuses the omnibox and navigates using typed input.
    document.querySelector('#btn-new-tab').click();
    await waitFor(() => document.querySelectorAll('#tab-list .tab-item').length === 2, 'segunda aba desenhada');
    await waitFor(() => document.activeElement?.id === 'omnibox', 'omnibox recebe foco');
    const omnibox = document.querySelector('#omnibox');
    omnibox.value = 'example.com/artigo';
    omnibox.dispatchEvent(new window.Event('input', { bubbles: true }));
    document.querySelector('#omnibox-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await waitFor(() => document.querySelector('#tab-list .tab-item.is-active .tab-subtitle')?.textContent === 'example.com', 'omnibox navega para o site');
    assert.equal(state.getActiveTab().url, 'https://example.com/artigo');
    assert.equal(document.querySelector('#btn-back').disabled, false);

    // Bookmark star adds an entry, updates the bar and lets the panel render.
    document.querySelector('#btn-bookmark').click();
    await waitFor(() => document.querySelectorAll('#bookmarks-bar-items .bookmark-chip').length === 1, 'favorito aparece na barra');
    assert.equal(document.querySelector('#btn-bookmark').getAttribute('aria-pressed'), 'true');
    document.querySelector('[data-panel="bookmarks"]').click();
    await waitFor(() => !document.querySelector('#panel-dock').hidden && document.querySelectorAll('#panel-body .panel-row').length === 1, 'painel de favoritos aberto');
    assert.equal(document.querySelector('#panel-title').textContent, 'Favoritos');
    dom.window.dispatchEvent(new dom.window.Event('resize'));
    await waitFor(() => spies.bounds.width === 778, 'bounds atualizados após abrir o painel');
    assert.ok(spies.bounds.width < 1114, 'painel aberto reduz a área de conteúdo');

    // A modal pauses native views and creates a stack on submit.
    document.querySelector('#btn-new-stack').click();
    await waitFor(() => window.document.querySelector('#prompt-value'), 'modal de nova pilha aberto');
    assert.equal(spies.overlay, true);
    const promptInput = document.querySelector('#prompt-value');
    promptInput.value = 'Estudos';
    document.querySelector('#modal-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await waitFor(() => state.data.stacks.length === 1, 'pilha criada');
    await waitFor(() => document.querySelector('#modal-root').children.length === 0, 'modal fechado');
    assert.equal(state.data.stacks[0].name, 'Estudos');
    assert.equal(document.querySelectorAll('#tab-list .stack-group').length, 1);
    assert.equal(spies.overlay, false);

    // Workspace creation via modal dialog.
    document.querySelector('#btn-new-workspace').click();
    await waitFor(() => document.querySelector('#prompt-value'), 'modal de novo espaço aberto');
    document.querySelector('#prompt-value').value = 'Trabalho';
    document.querySelector('#modal-form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await waitFor(() => state.data.workspaces.length === 2 && document.querySelectorAll('#workspace-select option').length === 2, 'novo espaço listado');
    const originalWorkspace = state.data.workspaces[0].id;
    const select = document.querySelector('#workspace-select');
    select.value = originalWorkspace;
    select.dispatchEvent(new window.Event('change', { bubbles: true }));
    await waitFor(() => state.data.activeWorkspaceId === originalWorkspace && document.querySelectorAll('#tab-list .tab-item').length === 2, 'troca de volta ao espaço original');

    // Theme button updates the state and CSS palette.
    document.querySelector('#btn-theme').click();
    await waitFor(() => document.documentElement.dataset.theme === 'light', 'tema claro aplicado');
    assert.equal(state.settings.theme, 'light');

    // Quick command palette filters and opens settings.
    document.querySelector('#btn-commands').click();
    await waitFor(() => document.querySelector('#palette-input'), 'paleta aberta');
    assert.equal(spies.overlay, true);
    const paletteInput = document.querySelector('#palette-input');
    paletteInput.value = 'Abrir configurações';
    paletteInput.dispatchEvent(new window.Event('input', { bubbles: true }));
    assert.ok([...document.querySelectorAll('.palette-item-label')].some((item) => item.textContent === 'Abrir configurações'));
    paletteInput.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
    await waitFor(() => state.getActiveTab().url === SETTINGS_URL, 'comando abriu configurações');
    await waitFor(() => document.querySelector('#palette-root').children.length === 0, 'paleta fechada após comando');
    assert.equal(spies.overlay, false);
    assert.equal(jsdomErrors.length, 0, jsdomErrors.map((error) => error.message).join('\n'));
  } finally {
    dom?.window.close();
    server.close();
  }
});

test('páginas internas de início e configurações funcionam com a ponte vnnInternal', async () => {
  const { server, origin } = await serveProject();
  const state = new BrowserState();
  state.updateSettings({ displayName: 'Ana', accent: '#6da9ff' });
  state.recordVisit({ url: 'https://example.com/', title: 'Exemplo' });
  const listeners = new Set();
  const importer = { scans: 0, runs: [], htmlImports: 0, scrolls: 0 };
  let openImporterCallback = null;
  const bridge = {
    getState: async () => ({
      settings: state.settings,
      history: state.data.history,
      bookmarks: state.data.bookmarks,
      version: '0.1.1',
      resolvedTheme: state.settings.theme === 'light' ? 'light' : 'dark',
      searchEngineLabels: { duckduckgo: 'DuckDuckGo', brave: 'Brave Search', google: 'Google', bing: 'Bing' },
    }),
    updateSettings: async (patch) => {
      state.updateSettings(patch);
      for (const listener of listeners) listener(await bridge.getState());
      return state.settings;
    },
    navigate: () => {},
    scanImportSources: async () => {
      importer.scans += 1;
      return { sources: [
        { id: 'chromium-vivaldi', engine: 'chromium', browserId: 'vivaldi', browserName: 'Vivaldi', profileName: 'Pessoal', hasBookmarks: true, hasHistory: true },
        { id: 'firefox-default', engine: 'firefox', browserId: 'firefox', browserName: 'Mozilla Firefox', profileName: 'default', hasBookmarks: true, hasHistory: false },
      ] };
    },
    runImport: async (payload) => {
      importer.runs.push(payload);
      return {
        ok: true, cancelled: false,
        totals: { bookmarksAdded: 2, bookmarksSkipped: 1, historyAdded: 3, historyUpdated: 1, historySkipped: 0 },
        results: [{ label: 'Vivaldi — Pessoal', bookmarksAdded: 2, bookmarksSkipped: 1, historyAdded: 3, historyUpdated: 1, historySkipped: 0, warnings: [] }],
      };
    },
    importHtml: async () => {
      importer.htmlImports += 1;
      return {
        ok: true, cancelled: false,
        totals: { bookmarksAdded: 1, bookmarksSkipped: 0, historyAdded: 0, historyUpdated: 0, historySkipped: 0 },
        results: [{ label: 'favoritos.html', bookmarksAdded: 1, bookmarksSkipped: 0, historyAdded: 0, historyUpdated: 0, historySkipped: 0, warnings: [] }],
      };
    },
    onOpenImporter: (callback) => { openImporterCallback = callback; },
    onState: (listener) => listeners.add(listener),
  };
  const errors = [];
  const virtualConsole = new VirtualConsole();
  virtualConsole.on('jsdomError', (error) => {
    if (!String(error.message).includes('Could not parse CSS stylesheet')) errors.push(error);
  });

  let startDom;
  let settingsDom;
  try {
    startDom = await JSDOM.fromURL(`${origin}/src/pages/start.html`, {
      runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole,
      beforeParse(window) { window.vnnInternal = bridge; },
    });
    await new Promise((resolve) => startDom.window.addEventListener('load', resolve, { once: true }));
    await waitFor(() => startDom.window.document.querySelectorAll('.shortcut-card').length === 6, 'atalhos da página inicial');
    assert.match(startDom.window.document.querySelector('#greeting-line').textContent, /ANA$/);
    assert.equal(startDom.window.document.querySelector('#engine-name').textContent, 'DuckDuckGo');
    assert.equal(startDom.window.document.documentElement.style.getPropertyValue('--accent'), '#6da9ff');
    assert.match(startDom.window.document.querySelector('#today-label').textContent, /./);
    assert.equal(startDom.window.document.querySelectorAll('.recent-item').length, 1);

    settingsDom = await JSDOM.fromURL(`${origin}/src/pages/settings.html`, {
      runScripts: 'dangerously', resources: 'usable', pretendToBeVisual: true, virtualConsole,
      beforeParse(window) {
        window.vnnInternal = bridge;
        window.HTMLElement.prototype.scrollIntoView = function scrollIntoView() {
          if (this.id === 'import-card') importer.scrolls += 1;
        };
      },
    });
    await new Promise((resolve) => settingsDom.window.addEventListener('load', resolve, { once: true }));
    const sd = settingsDom.window.document;
    await waitFor(() => sd.querySelector('#display-name').value === 'Ana', 'configurações carregam nome');
    assert.equal(sd.querySelector('[data-accent-option="#6da9ff"]').getAttribute('aria-pressed'), 'true');
    sd.querySelector('[data-theme-option="light"]').click();
    await waitFor(() => state.settings.theme === 'light' && settingsDom.window.document.documentElement.dataset.theme === 'light', 'tema alterado na página de configurações');
    sd.querySelector('#toggle-bookmarks').click();
    await waitFor(() => state.settings.showBookmarksBar === false, 'switch de favoritos alterado');
    assert.equal(sd.querySelector('#toggle-bookmarks').getAttribute('aria-checked'), 'false');

    // Importador: busca de perfis, seleção, execução e resultado.
    assert.equal(sd.querySelector('#run-import').disabled, true);
    sd.querySelector('#scan-import').click();
    await waitFor(() => sd.querySelectorAll('.import-source').length === 2, 'dois perfis de importação listados');
    assert.equal(importer.scans, 1);
    assert.equal(sd.querySelector('#import-sources-wrap').hidden, false);
    assert.match(sd.querySelector('#import-sources').textContent, /Vivaldi/);
    assert.match(sd.querySelector('#import-sources').textContent, /Favoritos/);
    assert.equal(sd.querySelector('#run-import').disabled, true);
    sd.querySelector('#import-select-all').click();
    assert.equal(sd.querySelectorAll('[data-import-source]:checked').length, 2);
    assert.equal(sd.querySelector('#run-import').disabled, false);
    assert.equal(sd.querySelector('#run-import').textContent, 'Importar 2 perfis');
    sd.querySelector('#run-import').click();
    await waitFor(() => sd.querySelector('.import-result-summary'), 'resultado da importação exibido');
    assert.equal(importer.runs.length, 1);
    assert.deepEqual(Array.from(importer.runs[0].sourceIds).sort(), ['chromium-vivaldi', 'firefox-default']);
    assert.equal(importer.runs[0].includeBookmarks, true);
    assert.equal(importer.runs[0].includeHistory, true);
    assert.match(sd.querySelector('#import-results').textContent, /2 favoritos adicionados/);
    assert.match(sd.querySelector('#import-results').textContent, /4 registros de histórico/);
    assert.equal(sd.querySelector('#import-status').dataset.tone, 'success');

    // Importação de arquivo HTML tem seu próprio caminho.
    sd.querySelector('#import-html-button').click();
    await waitFor(() => importer.htmlImports === 1 && /1 favorito adicionado/.test(sd.querySelector('#import-results').textContent), 'importação HTML exibida');
    assert.match(sd.querySelector('#import-results').textContent, /favoritos\.html/);

    // O comando da paleta sinaliza a página para rolar até o importador.
    openImporterCallback();
    assert.equal(importer.scrolls, 1);
    assert.equal(errors.length, 0, errors.map((error) => error.message).join('\n'));
  } finally {
    startDom?.window.close();
    settingsDom?.window.close();
    server.close();
  }
});
