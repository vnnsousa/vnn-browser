/**
 * Minimal in-memory Electron surface for exercising src/main/main.js under
 * `node --test`. It models only the APIs the main process uses. It does not
 * replace the real Electron smoke test (scripts/e2e.mjs).
 */
import { EventEmitter } from 'node:events';

class MockWebContents extends EventEmitter {
  constructor(id) {
    super();
    this.id = id;
    this._url = 'about:blank';
    this._title = '';
    this._destroyed = false;
    this._loading = false;
    this.sent = [];
    this.loadedUrls = [];
    this.reloadCount = 0;
    this.stopCount = 0;
    this.focusCount = 0;
    this.windowOpenHandler = null;
    let back = false;
    let forward = false;
    this.navigationHistory = {
      canGoBack: () => back,
      canGoForward: () => forward,
      goBack: () => { back = false; forward = true; },
      goForward: () => { forward = false; back = true; },
      set: (canBack, canForward) => { back = canBack; forward = canForward; },
      clear: () => { back = false; forward = false; },
    };
  }

  send(channel, ...args) { this.sent.push({ channel, args }); }
  isDestroyed() { return this._destroyed; }
  getURL() { return this._url; }
  getTitle() { return this._title; }
  isLoading() { return this._loading; }
  focus() { this.focusCount += 1; }
  reload() { this.reloadCount += 1; }
  stop() { this.stopCount += 1; this._loading = false; }
  close() { this._destroyed = true; }
  openDevTools() { this.devtoolsOpened = true; }
  setWindowOpenHandler(handler) { this.windowOpenHandler = handler; return { action: 'deny' }; }

  async loadURL(url) {
    this.loadedUrls.push(url);
    this._url = url;
    this._loading = true;
    this.emit('did-start-loading');
    // A deterministic title for assertions; tests may override before emitting
    // did-finish-load to simulate a page's own <title>.
    this._title = url.startsWith('vnn://start/') ? 'Nova guia' : url.startsWith('vnn://settings/') ? 'Configurações' : url;
    return undefined;
  }
}

class MockView {
  constructor() {
    this._bounds = { x: 0, y: 0, width: 0, height: 0 };
    this._visible = true;
    this._backgroundColor = null;
  }
  setBounds(bounds) { this._bounds = { ...bounds }; }
  getBounds() { return { ...this._bounds }; }
  setVisible(value) { this._visible = Boolean(value); }
  getVisible() { return this._visible; }
  setBackgroundColor(color) { this._backgroundColor = color; }
}

let nextWebContentsId = 50;

export class WebContentsView extends MockView {
  static instances = [];
  constructor(options) {
    super();
    this.options = options;
    this.webContents = new MockWebContents(++nextWebContentsId);
    WebContentsView.instances.push(this);
  }
}

export class BrowserWindow extends EventEmitter {
  static instances = [];
  static getAllWindows() { return BrowserWindow.instances.filter((window) => !window._closed); }

  constructor(options) {
    super();
    this.options = options;
    this._closed = false;
    this._maximized = false;
    this._minimized = false;
    this._fullScreen = false;
    this.webContents = new MockWebContents(++nextWebContentsId);
    this.webContents.loadFile = (filePath) => { this.loadedFile = filePath; };
    this.contentView = {
      children: [],
      addChildView: (view) => { this.contentView.children.push(view); },
      removeChildView: (view) => { this.contentView.children = this.contentView.children.filter((item) => item !== view); },
    };
    this.events = [];
    BrowserWindow.instances.push(this);
  }

  loadFile(filePath) { this.webContents.loadFile(filePath); }
  show() { this.shown = true; }
  isMinimized() { return this._minimized; }
  isDestroyed() { return this._closed; }
  setTitleBarOverlay(options) { this._titleBarOverlay = options; }
  setBackgroundColor(color) { this._backgroundColor = color; }
  setFullScreen(value) { this._fullScreen = Boolean(value); }
  isFullScreen() { return this._fullScreen; }
  getMediaSourceId() { return 'window:test:0'; }
}

class MockApp extends EventEmitter {
  constructor() {
    super();
    this.paths = {};
    this.appVersion = '0.1.1';
    this.exitCode = null;
  }
  setName(name) { this.name = name; }
  setPath(name, value) { this.paths[name] = value; }
  getPath(name) { return this.paths[name] ?? process.env.VNN_USER_DATA ?? '/tmp'; }
  getVersion() { return this.appVersion; }
  whenReady() { return Promise.resolve(); }
  exit(code) { this.exitCode = code; }
  quit() { this.emit('before-quit'); this.emit('will-quit'); this.emit('quit'); }
}

export const app = new MockApp();
export const ipcHandlers = new Map();
export const ipcListeners = new Map();
export const ipcMain = {
  handle(channel, handler) { ipcHandlers.set(channel, handler); },
  on(channel, listener) {
    if (!ipcListeners.has(channel)) ipcListeners.set(channel, []);
    ipcListeners.get(channel).push(listener);
  },
};
export const protocolHandlers = new Map();
export const protocol = {
  schemes: [],
  registerSchemesAsPrivileged(schemes) { this.schemes = schemes; },
  handle(scheme, handler) { protocolHandlers.set(scheme, handler); },
};
export const nativeTheme = Object.assign(new EventEmitter(), { shouldUseDarkColors: true });
export const Menu = { setApplicationMenu() {} };
export const dialog = {
  openDialogResult: { canceled: true, filePaths: [] },
  async showOpenDialog() { return this.openDialogResult; },
};
export const shell = {
  externalUrls: [],
  shownPaths: [],
  async openExternal(url) { this.externalUrls.push(url); },
  showItemInFolder(filePath) { this.shownPaths.push(filePath); },
};

class MockSession extends EventEmitter {
  setPermissionRequestHandler(handler) { this.permissionRequestHandler = handler; }
  setPermissionCheckHandler(handler) { this.permissionCheckHandler = handler; }
}
export const session = { defaultSession: new MockSession() };
