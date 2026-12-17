import test from 'node:test';
import assert from 'node:assert/strict';
import { BrowserState, DEFAULT_SETTINGS, ACCENTS } from '../src/main/browser-state.js';
import { HOME_URL, SETTINGS_URL } from '../src/main/navigation.js';

test('estado inicial contém um espaço e uma nova guia', () => {
  const state = new BrowserState();
  const snap = state.snapshot();
  assert.equal(snap.workspaces.length, 1);
  assert.equal(snap.tabs.length, 1);
  assert.equal(snap.activeTabId, snap.tabs[0].id);
  assert.equal(snap.tabs[0].url, HOME_URL);
  assert.deepEqual(snap.settings, { ...DEFAULT_SETTINGS });
});

test('cria, ativa, fecha e reabre abas', () => {
  const state = new BrowserState();
  const first = state.getActiveTab();
  const second = state.createTab({ url: 'https://example.com' });
  assert.equal(state.data.activeTabId, second.id);
  assert.equal(state.getActiveTab().url, 'https://example.com/');
  assert.equal(state.togglePin(second.id).pinned, true);

  state.closeTab(second.id);
  assert.equal(state.data.activeTabId, first.id);
  assert.equal(state.data.tabs.length, 1);
  const restored = state.reopenClosedTab();
  assert.equal(restored.id, second.id);
  assert.equal(restored.url, 'https://example.com/');
  assert.equal(state.data.activeTabId, second.id);
  assert.equal(restored.pinned, true);
});

test('fechar a última aba cria uma nova guia de forma transparente', () => {
  const state = new BrowserState();
  const oldId = state.data.activeTabId;
  state.closeTab(oldId);
  assert.equal(state.data.tabs.length, 1);
  assert.notEqual(state.data.activeTabId, oldId);
  assert.equal(state.getActiveTab().url, HOME_URL);
});

test('cicla abas do espaço atual', () => {
  const state = new BrowserState();
  const a = state.getActiveTab();
  const b = state.createTab({ url: 'https://b.example/' });
  const c = state.createTab({ url: 'https://c.example/' });
  assert.equal(state.cycleTab(1).id, a.id);
  assert.equal(state.cycleTab(-1).id, c.id);
  assert.equal(state.data.activeTabId, c.id);
  assert.equal(b.id.length > 0, true);
});

test('cria, troca, renomeia e exclui espaços de trabalho', () => {
  const state = new BrowserState();
  const personal = state.getActiveWorkspace();
  const work = state.createWorkspace('Trabalho');
  assert.equal(state.data.activeWorkspaceId, work.id);
  assert.equal(state.getActiveTab().workspaceId, work.id);
  assert.equal(state.getTabsForWorkspace(work.id).length, 1);

  state.renameWorkspace(work.id, 'Projetos');
  assert.equal(state.data.workspaces.find((item) => item.id === work.id).name, 'Projetos');
  state.switchWorkspace(personal.id);
  assert.equal(state.data.activeTabId, state.getTabsForWorkspace(personal.id)[0].id);
  state.switchWorkspace(work.id);
  state.deleteWorkspace(work.id);
  assert.equal(state.data.activeWorkspaceId, personal.id);
  assert.equal(state.data.workspaces.length, 1);
  assert.equal(state.data.tabs.some((tab) => tab.workspaceId === work.id), false);
  assert.throws(() => state.deleteWorkspace(personal.id), /pelo menos um/i);
});

test('pilhas agrupam, recolhem, renomeiam e liberam abas', () => {
  const state = new BrowserState();
  const a = state.getActiveTab();
  const b = state.createTab({ url: 'https://b.example/' });
  const stack = state.createStack(a.id, 'Pesquisa');
  assert.equal(state.createStack(a.id, 'Outra'), stack);
  state.assignTabToStack(b.id, stack.id);
  assert.deepEqual(state.getTabsForWorkspace().filter((tab) => tab.stackId === stack.id).map((tab) => tab.id), [a.id, b.id]);
  state.toggleStackCollapsed(stack.id);
  assert.equal(state.data.stacks.find((item) => item.id === stack.id).collapsed, true);
  state.renameStack(stack.id, 'Estudos');
  assert.equal(state.data.stacks.find((item) => item.id === stack.id).name, 'Estudos');
  state.deleteStack(stack.id);
  assert.equal(state.data.stacks.length, 0);
  assert.equal(state.data.tabs.every((tab) => tab.stackId === null), true);
});

test('fixar remove vínculo com pilha e divisão', () => {
  const state = new BrowserState();
  const a = state.getActiveTab();
  const b = state.createTab({ url: 'https://b.example/' });
  state.createStack(a.id, 'Pilha');
  state.splitWith(a.id, b.id);
  state.togglePin(a.id);
  assert.equal(a.pinned, true);
  assert.equal(a.stackId, null);
  assert.equal(a.tileGroupId, null);
  assert.equal(b.tileGroupId, null);
});

test('visualização dividida agrupa duas abas e encerra corretamente', () => {
  const state = new BrowserState();
  const a = state.getActiveTab();
  assert.deepEqual(state.toggleSplit(a.id), { split: false, reason: 'not-enough-tabs' });
  const b = state.createTab({ url: 'https://b.example/' });
  const result = state.toggleSplit(a.id);
  assert.equal(result.split, true);
  assert.equal(a.tileGroupId, b.tileGroupId);
  assert.notEqual(a.tileGroupId, null);

  state.activateTab(b.id);
  assert.equal(state.toggleSplit(b.id).split, false);
  assert.equal(a.tileGroupId, null);
  assert.equal(b.tileGroupId, null);

  state.splitWith(a.id, b.id);
  state.closeTab(b.id);
  assert.equal(a.tileGroupId, null);
  assert.equal(state.data.tabs.length, 1);
});

test('não divide abas de espaços diferentes', () => {
  const state = new BrowserState();
  const a = state.getActiveTab();
  const work = state.createWorkspace('Trabalho');
  const b = state.getActiveTab();
  assert.throws(() => state.splitWith(a.id, b.id), /mesmo espaço/i);
  assert.notEqual(work.id, a.workspaceId);
});

test('favoritos evitam duplicidade e podem ser editados', () => {
  const state = new BrowserState();
  const first = state.addBookmark({ title: 'Exemplo', url: 'https://example.com' });
  const again = state.addBookmark({ title: 'Outro título', url: 'https://example.com/' });
  assert.equal(again.id, first.id);
  assert.equal(state.data.bookmarks.length, 1);
  state.updateBookmark(first.id, { title: 'Novo título', url: 'https://example.org/' });
  assert.equal(first.title, 'Novo título');
  assert.equal(first.url, 'https://example.org/');
  state.addBookmark({ title: 'Dois', url: 'https://two.example/' });
  assert.throws(() => state.updateBookmark(first.id, { url: 'https://two.example/' }), /já existe/i);
  assert.equal(state.removeBookmark(first.id), true);
  assert.equal(state.data.bookmarks.length, 1);
  assert.throws(() => state.addBookmark({ url: 'javascript:alert(1)' }), /não pode/i);
});

test('histórico ignora páginas internas e agrupa visitas próximas', () => {
  const state = new BrowserState();
  assert.equal(state.recordVisit({ url: SETTINGS_URL, title: 'Config' }), null);
  const visit = state.recordVisit({ url: 'https://example.com/a', title: 'Primeiro' });
  assert.ok(visit);
  const same = state.recordVisit({ url: 'https://example.com/a', title: 'Título atualizado' });
  assert.equal(same.id, visit.id);
  assert.equal(state.data.history.length, 1);
  assert.equal(state.data.history[0].title, 'Título atualizado');
  state.recordVisit({ url: 'https://other.example/', title: 'Outro' });
  assert.equal(state.data.history.length, 2);
  state.removeHistory(visit.id);
  assert.equal(state.data.history.length, 1);
  state.clearHistory();
  assert.equal(state.data.history.length, 0);
});

test('notas podem ser criadas, editadas e excluídas', () => {
  const state = new BrowserState();
  const created = state.saveNote({ title: 'Ideia', body: 'Primeiro rascunho', url: 'https://example.com/' });
  assert.equal(created.title, 'Ideia');
  const updated = state.saveNote({ id: created.id, title: 'Ideia melhor', body: 'Texto novo', url: '' });
  assert.equal(updated.id, created.id);
  assert.equal(updated.title, 'Ideia melhor');
  assert.equal(updated.url, 'https://example.com/');
  assert.equal(state.data.notes.length, 1);
  assert.equal(state.deleteNote(created.id), true);
  assert.equal(state.data.notes.length, 0);
});

test('lista de leitura e downloads atualizam estado', () => {
  const state = new BrowserState();
  const item = state.addReading({ title: 'Ler', url: 'https://example.com/article' });
  assert.equal(state.addReading({ title: 'Duplicado', url: 'https://example.com/article' }).id, item.id);
  state.toggleReading(item.id);
  assert.equal(item.read, true);
  assert.throws(() => state.addReading({ url: 'vnn://settings/' }), /páginas da web/i);
  assert.equal(state.removeReading(item.id), true);

  const download = state.addDownload({ filename: 'arquivo.pdf', url: 'https://example.com/arquivo.pdf', totalBytes: 1000 });
  state.updateDownload(download.id, { receivedBytes: 1000, state: 'completed' });
  assert.equal(download.state, 'completed');
  assert.ok(download.completedAt);
  state.addDownload({ filename: 'andamento.zip', url: 'https://example.com/andamento.zip' });
  state.clearFinishedDownloads();
  assert.deepEqual(state.data.downloads.map((entry) => entry.filename), ['andamento.zip']);
});

test('configurações rejeitam valores inválidos e preservam padrões', () => {
  const state = new BrowserState();
  state.updateSettings({ theme: 'neon', accent: '#000000', searchEngine: 'yahoo', showBookmarksBar: false, displayName: '  Ana\u0000  ' });
  assert.equal(state.settings.theme, 'system');
  assert.equal(state.settings.accent, ACCENTS[0]);
  assert.equal(state.settings.searchEngine, 'duckduckgo');
  assert.equal(state.settings.showBookmarksBar, false);
  assert.equal(state.settings.displayName, 'Ana');
  state.updateSettings({ theme: 'light', accent: ACCENTS[2], searchEngine: 'brave' });
  assert.equal(state.settings.theme, 'light');
  assert.equal(state.settings.accent, ACCENTS[2]);
  assert.equal(state.settings.searchEngine, 'brave');
});

test('importação adiciona itens novos, deduplica e mantém histórico mais recente', () => {
  const state = new BrowserState();
  state.addBookmark({ title: 'Existente', url: 'https://existing.example/' });
  state.recordVisit({ url: 'https://existing.example/', title: 'Existente' });
  const originalBookmark = state.data.bookmarks[0];
  const originalHistory = state.data.history[0];
  const report = state.importData({
    bookmarks: [
      { title: 'Existente de novo', url: 'https://existing.example/', addedAt: '2025-01-01T00:00:00.000Z' },
      { title: 'Importado', url: 'https://imported.example/', addedAt: '2025-02-01T00:00:00.000Z' },
      { title: 'Inválido', url: 'javascript:alert(1)' },
      { title: 'Duplicado', url: 'https://imported.example/' },
    ],
    history: [
      { title: 'Importado', url: 'https://imported.example/', visitedAt: '2025-03-01T00:00:00.000Z' },
      { title: 'Mais novo', url: 'https://imported.example/', visitedAt: '2025-04-01T00:00:00.000Z' },
      { title: 'Existente atualizado', url: 'https://existing.example/', visitedAt: '2099-01-01T00:00:00.000Z' },
      { title: 'Interno', url: 'vnn://start/', visitedAt: '2025-05-01T00:00:00.000Z' },
    ],
  });
  assert.equal(report.bookmarksAdded, 1);
  assert.equal(report.bookmarksSkipped, 3);
  assert.equal(report.historyAdded, 1);
  assert.equal(report.historyUpdated, 2);
  assert.equal(report.historySkipped, 1);
  assert.equal(state.data.bookmarks.length, 2);
  assert.equal(state.data.bookmarks[0].id, originalBookmark.id);
  assert.equal(state.data.bookmarks[1].title, 'Importado');
  assert.equal(state.data.bookmarks[1].addedAt, '2025-02-01T00:00:00.000Z');
  assert.equal(state.data.history.length, 2);
  assert.equal(state.data.history[0].url, 'https://existing.example/');
  assert.equal(state.data.history[0].id, originalHistory.id);
  assert.equal(state.data.history[0].title, 'Existente atualizado');
  assert.equal(state.data.history[1].url, 'https://imported.example/');
  assert.equal(state.data.history[1].visitedAt, '2025-04-01T00:00:00.000Z');
  // Repetir a mesma importação não cria duplicatas.
  const again = state.importData({
    bookmarks: [{ title: 'Importado', url: 'https://imported.example/' }],
    history: [{ title: 'Importado', url: 'https://imported.example/', visitedAt: '2025-03-01T00:00:00.000Z' }],
  });
  assert.equal(again.bookmarksAdded, 0);
  assert.equal(again.historyAdded, 0);
  assert.equal(again.historyUpdated, 0);
  assert.equal(state.data.bookmarks.length, 2);
  assert.equal(state.data.history.length, 2);
});

test('estado persistido é higienizado ao carregar', () => {
  const raw = {
    version: 1,
    settings: { theme: 'dark', accent: '#6da9ff', searchEngine: 'google', reduceMotion: true },
    workspaces: [{ id: 'w1', name: 'Casa', color: '#ff626c' }],
    activeWorkspaceId: 'w1',
    tabs: [
      { id: 't1', workspaceId: 'w1', title: 'Boa', url: 'https://example.com', stackId: 'inexistente', tileGroupId: 'g1' },
      { id: 't2', workspaceId: 'w1', title: 'Má', url: 'javascript:alert(1)', tileGroupId: 'g1' },
      { id: 't3', workspaceId: 'w-desconhecido', title: 'Fora', url: 'https://fora.example/' },
    ],
    activeTabId: 't2',
    stacks: [{ id: 's1', workspaceId: 'w1', name: 'Pilha válida' }, { id: 's2', workspaceId: 'w-x', name: 'Pilha fora' }],
    bookmarks: [{ id: 'b1', title: 'Ruim', url: 'file:///etc/passwd' }, { id: 'b2', title: 'Bom', url: 'https://example.org/' }],
    history: [{ id: 'h1', title: 'Interna', url: 'vnn://start/' }, { id: 'h2', title: 'Web', url: 'https://example.com/' }],
  };
  const state = new BrowserState(raw).snapshot();
  assert.equal(state.workspaces.length, 1);
  assert.deepEqual(state.tabs.map((tab) => tab.id), ['t1', 't2']);
  assert.equal(state.tabs[1].url, HOME_URL);
  assert.equal(state.tabs[0].url, 'https://example.com/');
  assert.equal(state.tabs[0].stackId, null);
  assert.equal(state.stacks.length, 0);
  assert.equal(state.bookmarks.length, 1);
  assert.equal(state.history.length, 1);
  assert.equal(state.settings.theme, 'dark');
  // t2 was repaired to the start page, but it's still the active tab and loads a safe URL.
  assert.equal(state.tabs.find((tab) => tab.id === state.activeTabId).url, HOME_URL);
  // Both surviving tabs belong to the same workspace, so their valid split group is preserved.
  assert.equal(state.tabs[0].tileGroupId, 'g1');
});

test('round-trip do snapshot mantém dados essenciais', () => {
  const state = new BrowserState();
  const tab = state.createTab({ url: 'https://example.com/' });
  state.createStack(tab.id, 'Projeto');
  state.addBookmark({ title: 'Exemplo', url: 'https://example.com/' });
  state.saveNote({ title: 'Nota', body: 'Corpo' });
  const restored = new BrowserState(JSON.parse(JSON.stringify(state.snapshot())));
  const snap = restored.snapshot();
  assert.equal(snap.tabs.length, 2);
  assert.equal(snap.stacks.length, 1);
  assert.equal(snap.bookmarks.length, 1);
  assert.equal(snap.notes.length, 1);
  assert.equal(snap.activeTabId, tab.id);
});
