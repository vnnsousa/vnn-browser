import { randomUUID } from 'node:crypto';
import {
  HOME_URL,
  SEARCH_ENGINE_IDS,
  normalizeNavigableUrl,
  sanitizeFaviconUrl,
  titleForUrl,
  isWebUrl,
} from './navigation.js';

export const THEMES = Object.freeze(['system', 'dark', 'light']);
export const ACCENTS = Object.freeze(['#ff626c', '#ffb648', '#52d3a2', '#6da9ff', '#c88cff']);
export const WORKSPACE_COLORS = Object.freeze(['#ff626c', '#ffb648', '#52d3a2', '#6da9ff', '#c88cff', '#ff8f70']);
export const STACK_COLORS = Object.freeze(['#ff626c', '#ffb648', '#52d3a2', '#6da9ff', '#c88cff', '#ff8f70']);

export const DEFAULT_SETTINGS = Object.freeze({
  theme: 'system',
  accent: ACCENTS[0],
  searchEngine: 'duckduckgo',
  showBookmarksBar: true,
  reduceMotion: false,
  displayName: '',
});

export const DOWNLOAD_STATES = Object.freeze(['progressing', 'completed', 'cancelled', 'interrupted']);

const MAX_TITLE = 240;
const MAX_NAME = 48;
const MAX_HISTORY = 1500;
const MAX_NOTES = 300;
const MAX_DOWNLOADS = 150;
const MAX_CLOSED_TABS = 30;

function nowIso() {
  return new Date().toISOString();
}

function makeId(prefix) {
  return `${prefix}_${randomUUID()}`;
}

function clone(value) {
  return structuredClone(value);
}

function cleanText(value, maxLength, fallback = '') {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\r\n?/g, '\n').trim();
  return cleaned.slice(0, maxLength) || fallback;
}

function cleanName(value, fallback) {
  if (typeof value !== 'string') return fallback;
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, MAX_NAME) || fallback;
}

function normalizeSettingsPatch(patch) {
  const result = {};
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) return result;

  if (THEMES.includes(patch.theme)) result.theme = patch.theme;
  if (ACCENTS.includes(patch.accent)) result.accent = patch.accent;
  if (SEARCH_ENGINE_IDS.includes(patch.searchEngine)) result.searchEngine = patch.searchEngine;
  if (typeof patch.showBookmarksBar === 'boolean') result.showBookmarksBar = patch.showBookmarksBar;
  if (typeof patch.reduceMotion === 'boolean') result.reduceMotion = patch.reduceMotion;
  if (typeof patch.displayName === 'string') {
    result.displayName = patch.displayName.replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 30);
  }
  return result;
}

function defaultData() {
  const workspaceId = makeId('ws');
  const tabId = makeId('tab');
  return {
    version: 1,
    settings: { ...DEFAULT_SETTINGS },
    workspaces: [{ id: workspaceId, name: 'Pessoal', color: WORKSPACE_COLORS[0], createdAt: nowIso() }],
    activeWorkspaceId: workspaceId,
    tabs: [{
      id: tabId,
      workspaceId,
      title: 'Nova guia',
      url: HOME_URL,
      favicon: '',
      pinned: false,
      stackId: null,
      tileGroupId: null,
      loading: false,
      createdAt: nowIso(),
    }],
    activeTabId: tabId,
    stacks: [],
    bookmarks: [],
    history: [],
    notes: [],
    readingList: [],
    downloads: [],
    closedTabs: [],
  };
}

function sanitizeTab(raw, validWorkspaceIds, validStackIds) {
  if (!raw || typeof raw !== 'object') return null;
  const workspaceId = validWorkspaceIds.has(raw.workspaceId) ? raw.workspaceId : null;
  if (!workspaceId) return null;
  const url = normalizeNavigableUrl(raw.url) ?? HOME_URL;
  const id = typeof raw.id === 'string' && raw.id ? raw.id : makeId('tab');
  return {
    id,
    workspaceId,
    title: cleanText(raw.title, MAX_TITLE, titleForUrl(url)),
    url,
    favicon: sanitizeFaviconUrl(raw.favicon),
    pinned: raw.pinned === true,
    stackId: validStackIds.has(raw.stackId) ? raw.stackId : null,
    tileGroupId: typeof raw.tileGroupId === 'string' && raw.tileGroupId ? raw.tileGroupId : null,
    loading: false,
    createdAt: typeof raw.createdAt === 'string' ? raw.createdAt : nowIso(),
  };
}

function sanitizeData(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return defaultData();
  const safeSettings = { ...DEFAULT_SETTINGS, ...normalizeSettingsPatch(raw.settings) };

  let workspaces = [];
  if (Array.isArray(raw.workspaces)) {
    for (const item of raw.workspaces.slice(0, 50)) {
      if (!item || typeof item !== 'object') continue;
      const id = typeof item.id === 'string' && item.id ? item.id : makeId('ws');
      if (workspaces.some((workspace) => workspace.id === id)) continue;
      const colorIndex = workspaces.length % WORKSPACE_COLORS.length;
      workspaces.push({
        id,
        name: cleanName(item.name, `Espaço ${workspaces.length + 1}`),
        color: WORKSPACE_COLORS.includes(item.color) ? item.color : WORKSPACE_COLORS[colorIndex],
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
      });
    }
  }
  if (!workspaces.length) {
    workspaces = [{ id: makeId('ws'), name: 'Pessoal', color: WORKSPACE_COLORS[0], createdAt: nowIso() }];
  }

  const workspaceIds = new Set(workspaces.map((workspace) => workspace.id));
  const activeWorkspaceId = workspaceIds.has(raw.activeWorkspaceId) ? raw.activeWorkspaceId : workspaces[0].id;

  let stacks = [];
  const stackIds = new Set();
  if (Array.isArray(raw.stacks)) {
    for (const item of raw.stacks.slice(0, 100)) {
      if (!item || typeof item !== 'object') continue;
      if (!workspaceIds.has(item.workspaceId)) continue;
      const id = typeof item.id === 'string' && item.id ? item.id : makeId('stack');
      if (stackIds.has(id)) continue;
      stackIds.add(id);
      stacks.push({
        id,
        workspaceId: item.workspaceId,
        name: cleanName(item.name, `Pilha ${stacks.length + 1}`),
        color: STACK_COLORS.includes(item.color) ? item.color : STACK_COLORS[stacks.length % STACK_COLORS.length],
        collapsed: item.collapsed === true,
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
      });
    }
  }

  const tabs = [];
  const tabIds = new Set();
  if (Array.isArray(raw.tabs)) {
    for (const item of raw.tabs.slice(0, 500)) {
      const tab = sanitizeTab(item, workspaceIds, stackIds);
      if (!tab || tabIds.has(tab.id)) continue;
      tabIds.add(tab.id);
      tabs.push(tab);
    }
  }
  for (const workspace of workspaces) {
    if (!tabs.some((tab) => tab.workspaceId === workspace.id)) {
      tabs.push({
        id: makeId('tab'),
        workspaceId: workspace.id,
        title: 'Nova guia',
        url: HOME_URL,
        favicon: '',
        pinned: false,
        stackId: null,
        tileGroupId: null,
        loading: false,
        createdAt: nowIso(),
      });
    }
  }
  // Repair stacks that ended up empty or referencing the wrong workspace.
  const usedStackIds = new Set(tabs.filter((tab) => tab.stackId).map((tab) => tab.stackId));
  stacks = stacks.filter((stack) => usedStackIds.has(stack.id));
  const finalStackIds = new Set(stacks.map((stack) => stack.id));
  for (const tab of tabs) if (tab.stackId && !finalStackIds.has(tab.stackId)) tab.stackId = null;
  for (const tab of tabs) if (tab.pinned) tab.stackId = null;

  let activeTabId = tabs.some((tab) => tab.id === raw.activeTabId && tab.workspaceId === activeWorkspaceId)
    ? raw.activeTabId
    : (tabs.find((tab) => tab.workspaceId === activeWorkspaceId)?.id ?? tabs[0].id);

  const bookmarks = [];
  if (Array.isArray(raw.bookmarks)) {
    const seen = new Set();
    for (const item of raw.bookmarks.slice(0, 2000)) {
      if (!item || typeof item !== 'object') continue;
      const url = normalizeNavigableUrl(item.url);
      if (!url || seen.has(url)) continue;
      seen.add(url);
      bookmarks.push({
        id: typeof item.id === 'string' && item.id ? item.id : makeId('bm'),
        title: cleanText(item.title, MAX_TITLE, titleForUrl(url)),
        url,
        addedAt: typeof item.addedAt === 'string' ? item.addedAt : nowIso(),
      });
    }
  }

  const history = [];
  if (Array.isArray(raw.history)) {
    for (const item of raw.history.slice(0, MAX_HISTORY)) {
      if (!item || typeof item !== 'object') continue;
      const url = normalizeNavigableUrl(item.url);
      if (!url || !isWebUrl(url)) continue;
      history.push({
        id: typeof item.id === 'string' && item.id ? item.id : makeId('hist'),
        title: cleanText(item.title, MAX_TITLE, titleForUrl(url)),
        url,
        visitedAt: typeof item.visitedAt === 'string' ? item.visitedAt : nowIso(),
      });
    }
  }

  const notes = [];
  if (Array.isArray(raw.notes)) {
    for (const item of raw.notes.slice(0, MAX_NOTES)) {
      if (!item || typeof item !== 'object') continue;
      notes.push({
        id: typeof item.id === 'string' && item.id ? item.id : makeId('note'),
        title: cleanText(item.title, 120, 'Nota sem título'),
        body: cleanText(item.body, 20000),
        url: normalizeNavigableUrl(item.url) ?? '',
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : nowIso(),
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : nowIso(),
      });
    }
  }

  const readingList = [];
  if (Array.isArray(raw.readingList)) {
    const seen = new Set();
    for (const item of raw.readingList.slice(0, 500)) {
      if (!item || typeof item !== 'object') continue;
      const url = normalizeNavigableUrl(item.url);
      if (!url || !isWebUrl(url) || seen.has(url)) continue;
      seen.add(url);
      readingList.push({
        id: typeof item.id === 'string' && item.id ? item.id : makeId('read'),
        title: cleanText(item.title, MAX_TITLE, titleForUrl(url)),
        url,
        read: item.read === true,
        addedAt: typeof item.addedAt === 'string' ? item.addedAt : nowIso(),
      });
    }
  }

  const downloads = [];
  if (Array.isArray(raw.downloads)) {
    for (const item of raw.downloads.slice(0, MAX_DOWNLOADS)) {
      if (!item || typeof item !== 'object' || typeof item.url !== 'string') continue;
      downloads.push({
        id: typeof item.id === 'string' && item.id ? item.id : makeId('dl'),
        filename: cleanText(item.filename, 260, 'download'),
        url: item.url,
        path: typeof item.path === 'string' ? item.path : '',
        totalBytes: Number.isFinite(item.totalBytes) && item.totalBytes >= 0 ? item.totalBytes : 0,
        receivedBytes: Number.isFinite(item.receivedBytes) && item.receivedBytes >= 0 ? item.receivedBytes : 0,
        state: DOWNLOAD_STATES.includes(item.state) ? (item.state === 'progressing' ? 'interrupted' : item.state) : 'interrupted',
        startedAt: typeof item.startedAt === 'string' ? item.startedAt : nowIso(),
        completedAt: typeof item.completedAt === 'string' ? item.completedAt : null,
      });
    }
  }

  const closedTabs = [];
  if (Array.isArray(raw.closedTabs)) {
    for (const item of raw.closedTabs.slice(0, MAX_CLOSED_TABS)) {
      const tab = sanitizeTab(item, workspaceIds, new Set());
      if (!tab) continue;
      tab.tileGroupId = null;
      tab.stackId = null;
      closedTabs.push(tab);
    }
  }

  const data = {
    version: 1,
    settings: safeSettings,
    workspaces,
    activeWorkspaceId,
    tabs,
    activeTabId,
    stacks,
    bookmarks,
    history,
    notes,
    readingList,
    downloads,
    closedTabs,
  };

  return normalizeTileGroupsInData(data);
}

function normalizeTileGroupsInData(data) {
  const groups = new Map();
  for (const tab of data.tabs) {
    if (!tab.tileGroupId) continue;
    if (!groups.has(tab.tileGroupId)) groups.set(tab.tileGroupId, []);
    groups.get(tab.tileGroupId).push(tab);
  }
  for (const tabs of groups.values()) {
    const workspaceIds = new Set(tabs.map((tab) => tab.workspaceId));
    if (tabs.length < 2 || workspaceIds.size !== 1) {
      for (const tab of tabs) tab.tileGroupId = null;
    }
  }
  return data;
}

export class BrowserState {
  constructor(rawData = null) {
    this.data = sanitizeData(rawData);
  }

  snapshot() {
    return clone(this.data);
  }

  toJSON() {
    return clone(this.data);
  }

  get settings() {
    return this.data.settings;
  }

  getActiveWorkspace() {
    return this.data.workspaces.find((workspace) => workspace.id === this.data.activeWorkspaceId) ?? this.data.workspaces[0];
  }

  getActiveTab() {
    return this.data.tabs.find((tab) => tab.id === this.data.activeTabId) ?? null;
  }

  getTabsForWorkspace(workspaceId = this.data.activeWorkspaceId) {
    return this.data.tabs.filter((tab) => tab.workspaceId === workspaceId);
  }

  getStacksForWorkspace(workspaceId = this.data.activeWorkspaceId) {
    return this.data.stacks.filter((stack) => stack.workspaceId === workspaceId);
  }

  #commitTab(tabId) {
    const tab = this.data.tabs.find((item) => item.id === tabId);
    if (!tab) throw new Error('Aba não encontrada.');
    if (this.data.activeTabId !== tabId) {
      this.data.activeWorkspaceId = tab.workspaceId;
      this.data.activeTabId = tabId;
    }
    return tab;
  }

  createWorkspace(name, { activate = true } = {}) {
    if (this.data.workspaces.length >= 50) throw new Error('Limite de espaços de trabalho atingido.');
    const workspace = {
      id: makeId('ws'),
      name: cleanName(name, `Espaço ${this.data.workspaces.length + 1}`),
      color: WORKSPACE_COLORS[this.data.workspaces.length % WORKSPACE_COLORS.length],
      createdAt: nowIso(),
    };
    this.data.workspaces.push(workspace);
    if (activate) this.switchWorkspace(workspace.id);
    return workspace;
  }

  switchWorkspace(workspaceId) {
    const workspace = this.data.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new Error('Espaço de trabalho não encontrado.');
    this.data.activeWorkspaceId = workspace.id;
    let first = this.data.tabs.find((tab) => tab.workspaceId === workspace.id);
    if (!first) first = this.createTab({ workspaceId: workspace.id, active: true });
    this.data.activeTabId = first.id;
    return workspace;
  }

  renameWorkspace(workspaceId, name) {
    const workspace = this.data.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new Error('Espaço de trabalho não encontrado.');
    workspace.name = cleanName(name, workspace.name);
    return workspace;
  }

  deleteWorkspace(workspaceId) {
    if (this.data.workspaces.length <= 1) throw new Error('Mantenha pelo menos um espaço de trabalho.');
    const workspace = this.data.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new Error('Espaço de trabalho não encontrado.');
    this.data.tabs = this.data.tabs.filter((tab) => tab.workspaceId !== workspaceId);
    this.data.stacks = this.data.stacks.filter((stack) => stack.workspaceId !== workspaceId);
    this.data.workspaces = this.data.workspaces.filter((item) => item.id !== workspaceId);
    if (this.data.activeWorkspaceId === workspaceId) {
      this.data.activeWorkspaceId = this.data.workspaces[0].id;
      const first = this.data.tabs.find((tab) => tab.workspaceId === this.data.activeWorkspaceId);
      this.data.activeTabId = first?.id ?? null;
      if (!first) this.createTab({ workspaceId: this.data.activeWorkspaceId, active: true });
    }
    normalizeTileGroupsInData(this.data);
    return { deletedId: workspaceId };
  }

  createTab({ url = HOME_URL, workspaceId = this.data.activeWorkspaceId, title = '', active = true, pinned = false } = {}) {
    if (this.data.tabs.length >= 500) throw new Error('Limite de abas atingido.');
    const workspace = this.data.workspaces.find((item) => item.id === workspaceId);
    if (!workspace) throw new Error('Espaço de trabalho não encontrado.');
    if (this.getTabsForWorkspace(workspaceId).length >= 100) throw new Error('Limite de 100 abas por espaço atingido.');
    const normalized = normalizeNavigableUrl(url);
    if (!normalized) throw new Error('Este endereço não pode ser aberto pelo VNN Browser.');

    const tab = {
      id: makeId('tab'),
      workspaceId,
      title: cleanText(title, MAX_TITLE, titleForUrl(normalized)),
      url: normalized,
      favicon: '',
      pinned: pinned === true,
      stackId: null,
      tileGroupId: null,
      loading: false,
      createdAt: nowIso(),
    };
    this.data.tabs.push(tab);
    if (active) {
      this.data.activeWorkspaceId = workspaceId;
      this.data.activeTabId = tab.id;
    }
    return tab;
  }

  activateTab(tabId) {
    return this.#commitTab(tabId);
  }

  updateTab(tabId, patch) {
    const tab = this.data.tabs.find((item) => item.id === tabId);
    if (!tab) return null;
    if (patch && typeof patch === 'object') {
      if (typeof patch.title === 'string') tab.title = cleanText(patch.title, MAX_TITLE, titleForUrl(tab.url));
      if (typeof patch.url === 'string') {
        const normalized = normalizeNavigableUrl(patch.url);
        if (normalized) tab.url = normalized;
      }
      if (typeof patch.favicon === 'string') tab.favicon = sanitizeFaviconUrl(patch.favicon);
      if (typeof patch.loading === 'boolean') tab.loading = patch.loading;
    }
    return tab;
  }

  #leaveTileGroup(tab) {
    const previousGroup = tab.tileGroupId;
    tab.tileGroupId = null;
    if (!previousGroup) return;
    const remaining = this.data.tabs.filter((item) => item.tileGroupId === previousGroup);
    if (remaining.length < 2) for (const item of remaining) item.tileGroupId = null;
  }

  #pruneEmptyStacks() {
    const used = new Set(this.data.tabs.filter((tab) => tab.stackId).map((tab) => tab.stackId));
    this.data.stacks = this.data.stacks.filter((stack) => used.has(stack.id));
  }

  closeTab(tabId, { record = true } = {}) {
    const index = this.data.tabs.findIndex((tab) => tab.id === tabId);
    if (index < 0) throw new Error('Aba não encontrada.');
    const [tab] = this.data.tabs.splice(index, 1);
    this.#leaveTileGroup(tab);
    normalizeTileGroupsInData(this.data);

    if (record) {
      this.data.closedTabs.push({ ...tab, loading: false, tileGroupId: null, stackId: null, closedAt: nowIso() });
      if (this.data.closedTabs.length > MAX_CLOSED_TABS) this.data.closedTabs.splice(0, this.data.closedTabs.length - MAX_CLOSED_TABS);
    }
    this.#pruneEmptyStacks();

    if (this.data.activeTabId === tabId) {
      const workspaceTabs = this.data.tabs.filter((item) => item.workspaceId === tab.workspaceId);
      if (workspaceTabs.length) {
        this.data.activeTabId = workspaceTabs[Math.min(index, workspaceTabs.length - 1)].id;
      } else if (this.data.activeWorkspaceId === tab.workspaceId) {
        const replacement = this.createTab({ workspaceId: tab.workspaceId, active: true });
        this.data.activeTabId = replacement.id;
      } else {
        this.data.activeTabId = this.getTabsForWorkspace(this.data.activeWorkspaceId)[0]?.id ?? null;
      }
    }
    return { closedId: tabId, activeTabId: this.data.activeTabId };
  }

  reopenClosedTab() {
    const tab = this.data.closedTabs.pop();
    if (!tab) return null;
    if (this.data.tabs.some((item) => item.id === tab.id)) tab.id = makeId('tab');
    const targetWorkspace = this.data.workspaces.some((workspace) => workspace.id === tab.workspaceId)
      ? tab.workspaceId
      : this.data.activeWorkspaceId;
    const restored = {
      ...tab,
      workspaceId: targetWorkspace,
      favicon: sanitizeFaviconUrl(tab.favicon),
      loading: false,
      stackId: null,
      tileGroupId: null,
      createdAt: nowIso(),
    };
    delete restored.closedAt;
    this.data.tabs.push(restored);
    this.data.activeWorkspaceId = targetWorkspace;
    this.data.activeTabId = restored.id;
    return restored;
  }

  cycleTab(direction = 1) {
    const tabs = this.getTabsForWorkspace();
    if (tabs.length < 2) return this.getActiveTab();
    const index = Math.max(0, tabs.findIndex((tab) => tab.id === this.data.activeTabId));
    const next = tabs[(index + (direction >= 0 ? 1 : -1) + tabs.length) % tabs.length];
    this.data.activeTabId = next.id;
    return next;
  }

  togglePin(tabId) {
    const tab = this.#commitTab(tabId);
    tab.pinned = !tab.pinned;
    if (tab.pinned) {
      this.#leaveTileGroup(tab);
      tab.stackId = null;
      this.#pruneEmptyStacks();
    }
    return tab;
  }

  createStack(tabId, name = 'Nova pilha') {
    const tab = this.data.tabs.find((item) => item.id === tabId);
    if (!tab) throw new Error('Aba não encontrada.');
    if (tab.stackId) return this.data.stacks.find((stack) => stack.id === tab.stackId) ?? null;
    if (this.data.stacks.length >= 100) throw new Error('Limite de pilhas atingido.');
    const stack = {
      id: makeId('stack'),
      workspaceId: tab.workspaceId,
      name: cleanName(name, 'Nova pilha'),
      color: STACK_COLORS[this.data.stacks.length % STACK_COLORS.length],
      collapsed: false,
      createdAt: nowIso(),
    };
    this.data.stacks.push(stack);
    tab.stackId = stack.id;
    tab.pinned = false;
    return stack;
  }

  assignTabToStack(tabId, stackId) {
    const tab = this.data.tabs.find((item) => item.id === tabId);
    if (!tab) throw new Error('Aba não encontrada.');
    if (stackId == null) {
      tab.stackId = null;
      this.#pruneEmptyStacks();
      return tab;
    }
    const stack = this.data.stacks.find((item) => item.id === stackId);
    if (!stack) throw new Error('Pilha não encontrada.');
    if (stack.workspaceId !== tab.workspaceId) throw new Error('A pilha pertence a outro espaço de trabalho.');
    tab.stackId = stack.id;
    tab.pinned = false;
    this.#pruneEmptyStacks();
    return tab;
  }

  renameStack(stackId, name) {
    const stack = this.data.stacks.find((item) => item.id === stackId);
    if (!stack) throw new Error('Pilha não encontrada.');
    stack.name = cleanName(name, stack.name);
    return stack;
  }

  deleteStack(stackId) {
    const stack = this.data.stacks.find((item) => item.id === stackId);
    if (!stack) throw new Error('Pilha não encontrada.');
    for (const tab of this.data.tabs) if (tab.stackId === stackId) tab.stackId = null;
    this.data.stacks = this.data.stacks.filter((item) => item.id !== stackId);
    return { deletedId: stackId };
  }

  toggleStackCollapsed(stackId) {
    const stack = this.data.stacks.find((item) => item.id === stackId);
    if (!stack) throw new Error('Pilha não encontrada.');
    stack.collapsed = !stack.collapsed;
    return stack;
  }

  splitWith(tabAId, tabBId) {
    const a = this.data.tabs.find((tab) => tab.id === tabAId);
    const b = this.data.tabs.find((tab) => tab.id === tabBId);
    if (!a || !b) throw new Error('Aba não encontrada.');
    if (a.id === b.id) throw new Error('Escolha duas abas diferentes para dividir a tela.');
    if (a.workspaceId !== b.workspaceId) throw new Error('As duas abas precisam estar no mesmo espaço de trabalho.');
    if (a.tileGroupId && a.tileGroupId === b.tileGroupId) return { split: true, tabs: [a.id, b.id] };
    const groupId = makeId('tile');
    this.#leaveTileGroup(a);
    this.#leaveTileGroup(b);
    a.tileGroupId = groupId;
    b.tileGroupId = groupId;
    normalizeTileGroupsInData(this.data);
    return { split: true, tabs: [a.id, b.id] };
  }

  toggleSplit(tabId = this.data.activeTabId) {
    const tab = this.#commitTab(tabId);
    if (tab.tileGroupId) {
      this.#leaveTileGroup(tab);
      normalizeTileGroupsInData(this.data);
      return { split: false };
    }
    const tabs = this.getTabsForWorkspace(tab.workspaceId).filter((item) => item.id !== tab.id);
    if (!tabs.length) return { split: false, reason: 'not-enough-tabs' };
    const index = tabs.findIndex((item) => item.id === this.data.tabs.find((candidate) => candidate.id === tab.id)?.id);
    const candidate = tabs.find((item) => !item.stackId) ?? tabs[0];
    return this.splitWith(tab.id, candidate.id);
  }

  addBookmark({ title = '', url } = {}) {
    const normalized = normalizeNavigableUrl(url);
    if (!normalized) throw new Error('Esta página não pode ser adicionada aos favoritos.');
    const existing = this.data.bookmarks.find((bookmark) => bookmark.url === normalized);
    if (existing) return existing;
    const bookmark = {
      id: makeId('bm'),
      title: cleanText(title, MAX_TITLE, titleForUrl(normalized)),
      url: normalized,
      addedAt: nowIso(),
    };
    this.data.bookmarks.unshift(bookmark);
    return bookmark;
  }

  updateBookmark(bookmarkId, patch) {
    const bookmark = this.data.bookmarks.find((item) => item.id === bookmarkId);
    if (!bookmark) throw new Error('Favorito não encontrado.');
    if (typeof patch?.title === 'string') bookmark.title = cleanText(patch.title, MAX_TITLE, bookmark.title);
    if (typeof patch?.url === 'string') {
      const normalized = normalizeNavigableUrl(patch.url);
      if (!normalized) throw new Error('Endereço inválido para o favorito.');
      if (this.data.bookmarks.some((item) => item.id !== bookmarkId && item.url === normalized)) {
        throw new Error('Já existe um favorito com este endereço.');
      }
      bookmark.url = normalized;
    }
    return bookmark;
  }

  removeBookmark(bookmarkId) {
    const before = this.data.bookmarks.length;
    this.data.bookmarks = this.data.bookmarks.filter((bookmark) => bookmark.id !== bookmarkId);
    return this.data.bookmarks.length !== before;
  }

  /**
   * Importa favoritos e histórico já normalizados de outros navegadores,
   * ignorando URLs não web, duplicatas e entradas sem data válida.
   */
  importData({ bookmarks = [], history = [] } = {}) {
    const result = {
      bookmarksAdded: 0,
      bookmarksSkipped: 0,
      historyAdded: 0,
      historyUpdated: 0,
      historySkipped: 0,
    };
    const knownBookmarkUrls = new Set(this.data.bookmarks.map((bookmark) => bookmark.url));
    const incomingBookmarks = Array.isArray(bookmarks) ? bookmarks.slice(0, 5000) : [];
    for (const raw of incomingBookmarks) {
      const normalized = normalizeNavigableUrl(raw?.url);
      if (!normalized || !isWebUrl(normalized) || knownBookmarkUrls.has(normalized)) {
        result.bookmarksSkipped += 1;
        continue;
      }
      const addedAt = typeof raw?.addedAt === 'string' && Number.isFinite(Date.parse(raw.addedAt))
        ? new Date(raw.addedAt).toISOString()
        : nowIso();
      this.data.bookmarks.push({
        id: makeId('bm'),
        title: cleanText(raw?.title, MAX_TITLE, titleForUrl(normalized)),
        url: normalized,
        addedAt,
      });
      knownBookmarkUrls.add(normalized);
      result.bookmarksAdded += 1;
    }
    if (this.data.bookmarks.length > 2000) this.data.bookmarks.length = 2000;

    const mergedHistory = new Map(this.data.history.map((entry) => [entry.url, { ...entry }]));
    const incomingHistory = Array.isArray(history) ? history.slice(0, 5000) : [];
    for (const raw of incomingHistory) {
      const normalized = normalizeNavigableUrl(raw?.url);
      if (!normalized || !isWebUrl(normalized)) {
        result.historySkipped += 1;
        continue;
      }
      const visitedAt = typeof raw?.visitedAt === 'string' && Number.isFinite(Date.parse(raw.visitedAt))
        ? new Date(raw.visitedAt).toISOString()
        : nowIso();
      const existing = mergedHistory.get(normalized);
      if (!existing) {
        mergedHistory.set(normalized, {
          id: makeId('hist'),
          title: cleanText(raw?.title, MAX_TITLE, titleForUrl(normalized)),
          url: normalized,
          visitedAt,
        });
        result.historyAdded += 1;
      } else if (Date.parse(visitedAt) > Date.parse(existing.visitedAt)) {
        existing.title = cleanText(raw?.title, MAX_TITLE, existing.title);
        existing.visitedAt = visitedAt;
        result.historyUpdated += 1;
      } else {
        result.historySkipped += 1;
      }
    }
    this.data.history = [...mergedHistory.values()]
      .sort((a, b) => Date.parse(b.visitedAt) - Date.parse(a.visitedAt))
      .slice(0, MAX_HISTORY);
    return result;
  }

  recordVisit({ url, title = '' }) {
    const normalized = normalizeNavigableUrl(url);
    if (!normalized || !isWebUrl(normalized)) return null;
    const now = nowIso();
    const latest = this.data.history[0];
    if (latest && latest.url === normalized && Date.now() - Date.parse(latest.visitedAt) < 30000) {
      latest.title = cleanText(title, MAX_TITLE, latest.title);
      latest.visitedAt = now;
      return latest;
    }
    const existingIndex = this.data.history.findIndex((item) => item.url === normalized);
    if (existingIndex >= 0) this.data.history.splice(existingIndex, 1);
    const entry = { id: makeId('hist'), title: cleanText(title, MAX_TITLE, titleForUrl(normalized)), url: normalized, visitedAt: now };
    this.data.history.unshift(entry);
    if (this.data.history.length > MAX_HISTORY) this.data.history.length = MAX_HISTORY;
    return entry;
  }

  removeHistory(historyId) {
    const before = this.data.history.length;
    this.data.history = this.data.history.filter((entry) => entry.id !== historyId);
    return this.data.history.length !== before;
  }

  clearHistory() {
    this.data.history = [];
  }

  saveNote({ id = null, title = '', body = '', url = '' } = {}) {
    const cleanBody = cleanText(body, 20000);
    const cleanTitle = cleanText(title, 120, 'Nota sem título');
    const cleanUrl = normalizeNavigableUrl(url) ?? '';
    const existing = id ? this.data.notes.find((note) => note.id === id) : null;
    if (existing) {
      existing.title = cleanTitle;
      existing.body = cleanBody;
      existing.url = cleanUrl || existing.url;
      existing.updatedAt = nowIso();
      return existing;
    }
    if (this.data.notes.length >= MAX_NOTES) throw new Error('Limite de notas atingido.');
    const note = { id: makeId('note'), title: cleanTitle, body: cleanBody, url: cleanUrl, createdAt: nowIso(), updatedAt: nowIso() };
    this.data.notes.unshift(note);
    return note;
  }

  deleteNote(noteId) {
    const before = this.data.notes.length;
    this.data.notes = this.data.notes.filter((note) => note.id !== noteId);
    return this.data.notes.length !== before;
  }

  addReading({ title = '', url } = {}) {
    const normalized = normalizeNavigableUrl(url);
    if (!normalized || !isWebUrl(normalized)) throw new Error('Só é possível adicionar páginas da web à lista de leitura.');
    const existing = this.data.readingList.find((item) => item.url === normalized);
    if (existing) return existing;
    const item = { id: makeId('read'), title: cleanText(title, MAX_TITLE, titleForUrl(normalized)), url: normalized, read: false, addedAt: nowIso() };
    this.data.readingList.unshift(item);
    return item;
  }

  removeReading(readingId) {
    const before = this.data.readingList.length;
    this.data.readingList = this.data.readingList.filter((item) => item.id !== readingId);
    return this.data.readingList.length !== before;
  }

  toggleReading(readingId) {
    const item = this.data.readingList.find((entry) => entry.id === readingId);
    if (!item) throw new Error('Item da lista de leitura não encontrado.');
    item.read = !item.read;
    return item;
  }

  addDownload({ id = null, filename, url, path = '', totalBytes = 0, receivedBytes = 0, state = 'progressing' } = {}) {
    if (this.data.downloads.length >= MAX_DOWNLOADS) this.data.downloads.length = MAX_DOWNLOADS - 1;
    const download = {
      id: id || makeId('dl'),
      filename: cleanText(filename, 260, 'download'),
      url: typeof url === 'string' ? url : '',
      path: typeof path === 'string' ? path : '',
      totalBytes: Number.isFinite(totalBytes) && totalBytes >= 0 ? totalBytes : 0,
      receivedBytes: Number.isFinite(receivedBytes) && receivedBytes >= 0 ? receivedBytes : 0,
      state: DOWNLOAD_STATES.includes(state) ? state : 'progressing',
      startedAt: nowIso(),
      completedAt: null,
    };
    this.data.downloads.unshift(download);
    return download;
  }

  updateDownload(downloadId, patch = {}) {
    const item = this.data.downloads.find((entry) => entry.id === downloadId);
    if (!item) return null;
    if (typeof patch.path === 'string') item.path = patch.path;
    if (Number.isFinite(patch.totalBytes) && patch.totalBytes >= 0) item.totalBytes = patch.totalBytes;
    if (Number.isFinite(patch.receivedBytes) && patch.receivedBytes >= 0) item.receivedBytes = patch.receivedBytes;
    if (DOWNLOAD_STATES.includes(patch.state)) {
      item.state = patch.state;
      if (['completed', 'cancelled', 'interrupted'].includes(patch.state)) item.completedAt = nowIso();
    }
    return item;
  }

  clearFinishedDownloads() {
    this.data.downloads = this.data.downloads.filter((item) => item.state === 'progressing');
  }

  updateSettings(patch) {
    Object.assign(this.data.settings, normalizeSettingsPatch(patch));
    return this.settings;
  }
}
