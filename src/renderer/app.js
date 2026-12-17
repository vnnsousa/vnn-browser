(() => {
  'use strict';

  const api = window.vnnUI;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

  const PANEL_TITLES = {
    bookmarks: 'Favoritos',
    workspaces: 'Espaços de trabalho',
    history: 'Histórico',
    notes: 'Notas',
    reading: 'Lista de leitura',
    downloads: 'Downloads',
  };
  const DOWNLOAD_LABELS = {
    progressing: 'Baixando',
    completed: 'Concluído',
    cancelled: 'Cancelado',
    interrupted: 'Interrompido',
  };
  const ACCENT_NAMES = {
    '#ff626c': 'Coral',
    '#ffb648': 'Âmbar',
    '#52d3a2': 'Menta',
    '#6da9ff': 'Céu',
    '#c88cff': 'Lilás',
  };

  let appState = null;
  let openPanelName = null;
  let lastPanelSignature = null;
  let lastRenderedPanel = null;
  let lastActiveTabId = null;
  let lastActiveUrl = null;
  let omniboxDirty = false;
  let overlaySent = false;
  let palette = null;
  let activeModal = null;
  let contextItems = null;
  let collapsedDock = false;

  function esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function icon(name, className = '') {
    return `<svg class="icon ${className}" aria-hidden="true"><use href="#i-${name}"></use></svg>`;
  }

  function normalizeText(value) {
    return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  function getHost(url) {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'vnn:') return parsed.hostname === 'settings' ? 'Configurações do VNN' : 'Página inicial';
      return parsed.hostname.replace(/^www\./i, '') || parsed.protocol.replace(':', '');
    } catch {
      return '';
    }
  }

  function isWebUrl(url) {
    try {
      const protocol = new URL(url).protocol;
      return protocol === 'http:' || protocol === 'https:';
    } catch {
      return false;
    }
  }

  function isInternalUrl(url) {
    try {
      return new URL(url).protocol === 'vnn:';
    } catch {
      return false;
    }
  }

  function initialFor(text) {
    const normalized = String(text ?? '').trim();
    return normalized ? Array.from(normalized)[0].toUpperCase() : '•';
  }

  function formatBytes(bytes) {
    const value = Number(bytes) || 0;
    if (value < 1024) return `${value} B`;
    if (value < 1024 * 1024) return `${(value / 1024).toFixed(value < 10240 ? 1 : 0)} KB`;
    if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`;
    return `${(value / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  }

  function formatRelative(iso) {
    const timestamp = Date.parse(iso);
    if (!Number.isFinite(timestamp)) return '';
    const delta = Math.max(0, Date.now() - timestamp);
    const minutes = Math.floor(delta / 60000);
    if (minutes < 1) return 'agora';
    if (minutes < 60) return `há ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `há ${hours} h`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `há ${days} d`;
    return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(new Date(timestamp));
  }

  function cleanError(error) {
    return String(error?.message ?? error ?? 'Algo deu errado.')
      .replace(/^Error invoking remote method '[^']+':\s*/i, '')
      .replace(/^Error:\s*/i, '');
  }

  async function runCommand(type, payload = {}) {
    return api.command(type, payload);
  }

  async function safeCommand(type, payload = {}) {
    try {
      return await runCommand(type, payload);
    } catch (error) {
      showToast(cleanError(error), 'error');
      return undefined;
    }
  }

  function showToast(message, tone = 'info', duration = 3300) {
    const root = $('#toasts');
    while (root.children.length >= 4) root.firstElementChild?.remove();
    const toast = document.createElement('div');
    toast.className = `toast is-${tone}`;
    toast.setAttribute('role', tone === 'error' ? 'alert' : 'status');
    const dot = document.createElement('span');
    dot.className = 'toast-dot';
    const text = document.createElement('span');
    text.textContent = message;
    toast.append(dot, text);
    root.appendChild(toast);
    setTimeout(() => {
      toast.classList.add('is-leaving');
      setTimeout(() => toast.remove(), 260);
    }, duration);
  }

  function currentWorkspace() {
    return appState.workspaces.find((workspace) => workspace.id === appState.activeWorkspaceId) ?? appState.workspaces[0];
  }

  function currentActiveTab() {
    return appState.tabs.find((tab) => tab.id === appState.activeTabId) ?? null;
  }

  function workspaceTabs(workspaceId = appState.activeWorkspaceId) {
    return appState.tabs.filter((tab) => tab.workspaceId === workspaceId);
  }

  function accentInk(hex) {
    const clean = String(hex).replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    const brightness = 0.299 * r + 0.587 * g + 0.114 * b;
    return brightness > 145 ? '#1d1118' : '#ffffff';
  }

  function applyAppearance() {
    const root = document.documentElement;
    root.dataset.theme = appState.app.resolvedTheme;
    root.dataset.reduceMotion = appState.settings.reduceMotion ? 'true' : 'false';
    root.style.setProperty('--accent', appState.settings.accent);
    root.style.setProperty('--accent-ink', accentInk(appState.settings.accent));
    const engineLabel = appState.searchEngineLabels[appState.settings.searchEngine] ?? 'DuckDuckGo';
    $('#omnibox').placeholder = `Pesquisar com ${engineLabel} ou digitar endereço`;
  }

  function syncOverlayMode() {
    const active = Boolean(
      $('#palette-root').children.length
      || $('#modal-root').children.length
      || $('#context-menu-root').children.length,
    );
    if (active !== overlaySent) {
      overlaySent = active;
      api.setOverlay(active);
    }
  }

  function faviconMarkup(tab, className = 'tab-favicon') {
    if (tab.favicon) {
      return `<span class="${className}" data-initial="${esc(initialFor(tab.title))}"><img src="${esc(tab.favicon)}" alt="" data-favicon></span>`;
    }
    if (String(tab.url).startsWith('vnn://')) {
      return `<span class="${className}"><img src="../pages/logo.svg" alt=""></span>`;
    }
    return `<span class="${className}">${esc(initialFor(tab.title || getHost(tab.url)))}</span>`;
  }

  function initialFromUrl(url) {
    return initialFor(getHost(url) || url);
  }

  /* ───────────────────────────── Tabs & workspaces ───────────────────────────── */

  function tabItemMarkup(tab) {
    const active = tab.id === appState.activeTabId;
    const subtitle = getHost(tab.url);
    return `
      <div class="tab-item ${active ? 'is-active' : ''} ${tab.pinned ? 'is-pinned' : ''}" role="tab" aria-selected="${active}" tabindex="${active ? '0' : '-1'}" data-tab-id="${esc(tab.id)}" title="${esc(tab.title)}\n${esc(tab.url)}">
        ${faviconMarkup(tab)}
        <span class="tab-copy">
          <span class="tab-title">${esc(tab.title)}</span>
          <span class="tab-subtitle">${esc(subtitle)}</span>
        </span>
        ${tab.pinned ? `<span class="tab-pin-mark" aria-hidden="true">${icon('pin')}</span>` : ''}
        ${tab.loading ? '<span class="tab-loading" aria-label="Carregando"></span>' : ''}
        <button type="button" class="tab-close" data-close-tab="${esc(tab.id)}" aria-label="Fechar ${esc(tab.title)}" title="Fechar aba">
          ${icon('x')}
        </button>
      </div>`;
  }

  function renderTabs() {
    const list = $('#tab-list');
    const oldScroll = list.scrollTop;
    const workspace = currentWorkspace();
    const tabs = workspaceTabs();
    const stacks = appState.stacks.filter((stack) => stack.workspaceId === workspace.id);
    const stackIds = new Set(stacks.map((stack) => stack.id));
    const pinned = tabs.filter((tab) => tab.pinned && !stackIds.has(tab.stackId));
    const loose = tabs.filter((tab) => !tab.pinned && !stackIds.has(tab.stackId));
    let html = '';

    if (pinned.length) {
      html += '<div class="group-label">Fixadas</div>';
      html += pinned.map(tabItemMarkup).join('');
    }

    for (const stack of stacks) {
      const stackTabs = tabs.filter((tab) => tab.stackId === stack.id);
      if (!stackTabs.length) continue;
      html += `
        <div class="stack-group ${stack.collapsed ? 'is-collapsed' : ''}" data-stack-group="${esc(stack.id)}">
          <button type="button" class="stack-header" data-stack-toggle="${esc(stack.id)}" aria-expanded="${!stack.collapsed}" title="${esc(stack.name)} — clique para ${stack.collapsed ? 'expandir' : 'recolher'}">
            <span class="stack-dot" style="background:${esc(stack.color)}"></span>
            <span class="stack-name">${esc(stack.name)}</span>
            <span class="stack-count">${stackTabs.length}</span>
            ${icon('chevron-down', 'stack-chevron icon-sm')}
          </button>
          <div class="stack-children">${stackTabs.map(tabItemMarkup).join('')}</div>
        </div>`;
    }

    if (loose.length) {
      if (pinned.length || stacks.length) html += '<div class="group-label">Abas</div>';
      html += loose.map(tabItemMarkup).join('');
    }
    if (!html) {
      html = '<div class="empty-tabs">Nenhuma aba por aqui. Use o botão abaixo para abrir uma nova.</div>';
    }
    list.innerHTML = html;
    list.scrollTop = oldScroll;

    const activeChanged = lastActiveTabId !== appState.activeTabId;
    if (activeChanged) {
      requestAnimationFrame(() => {
        list.querySelector('.tab-item.is-active')?.scrollIntoView({ block: 'nearest' });
      });
    }

    const select = $('#workspace-select');
    select.innerHTML = appState.workspaces.map((item) => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('');
    select.value = workspace.id;
    $('#workspace-dot').style.background = workspace.color;
    const pinnedCount = pinned.length;
    $('#tab-summary').textContent = `${tabs.length} ${tabs.length === 1 ? 'aba' : 'abas'}${pinnedCount ? ` · ${pinnedCount} fixada${pinnedCount > 1 ? 's' : ''}` : ''}`;
    $('#titlebar-label').textContent = `VNN Browser  ·  ${workspace.name}`;
  }

  /* ───────────────────────────── Toolbar & bookmarks bar ───────────────────────────── */

  function updateOmniboxVisual() {
    const input = $('#omnibox');
    const form = $('#omnibox-form');
    form.classList.toggle('has-value', input.value.length > 0);
    let use = 'globe';
    let className = '';
    try {
      const parsed = new URL(input.value || 'vnn://start/');
      if (parsed.protocol === 'https:') { use = 'shield'; className = 'is-secure'; }
      else if (parsed.protocol === 'http:') { use = 'globe'; }
      else if (parsed.protocol === 'vnn:') { use = parsed.hostname === 'settings' ? 'sliders' : 'home'; className = 'is-internal'; }
    } catch {
      // A pessoa está digitando; o ícone neutro é suficiente.
    }
    $('#site-icon-use').setAttribute('href', `#i-${use}`);
    const siteIcon = $('#site-icon');
    siteIcon.classList.toggle('is-secure', className === 'is-secure');
    siteIcon.classList.toggle('is-internal', className === 'is-internal');
  }

  function renderToolbar() {
    const active = currentActiveTab();
    const activeId = active?.id ?? null;
    const activeUrl = active?.url ?? '';
    const omnibox = $('#omnibox');
    if (activeId !== lastActiveTabId || (activeUrl !== lastActiveUrl && !omniboxDirty)) {
      omnibox.value = activeUrl;
      omniboxDirty = false;
      lastActiveUrl = activeUrl;
    }
    lastActiveTabId = activeId;
    updateOmniboxVisual();

    const navigation = appState.navigation ?? {};
    $('#btn-back').disabled = !navigation.canGoBack;
    $('#btn-forward').disabled = !navigation.canGoForward;
    $('#btn-reload').setAttribute('aria-label', active?.loading ? 'Parar carregamento' : 'Recarregar');
    $('#btn-reload').title = active?.loading ? 'Parar carregamento' : 'Recarregar (Ctrl+R)';
    $('#reload-icon use').setAttribute('href', active?.loading ? '#i-stop' : '#i-reload');

    const bookmarked = Boolean(active && appState.bookmarks.some((bookmark) => bookmark.url === active.url));
    $('#btn-bookmark').classList.toggle('is-on', bookmarked);
    $('#btn-bookmark').setAttribute('aria-pressed', String(bookmarked));
    $('#btn-bookmark').setAttribute('aria-label', bookmarked ? 'Remover dos favoritos' : 'Adicionar aos favoritos');
    $('#btn-bookmark').title = bookmarked ? 'Remover dos favoritos (Ctrl+D)' : 'Adicionar aos favoritos (Ctrl+D)';
    $('#bookmark-icon-use').setAttribute('href', bookmarked ? '#i-star-filled' : '#i-star');

    const split = Boolean(active?.tileGroupId);
    $('#btn-split').setAttribute('aria-pressed', String(split));
    $('#btn-split').title = split ? 'Sair da visualização dividida' : 'Dividir a tela com outra aba';
    $('#split-label').textContent = split ? 'Sair da divisão' : 'Dividir tela';

    $('#theme-icon use').setAttribute('href', appState.app.resolvedTheme === 'dark' ? '#i-sun' : '#i-moon');
    $('#btn-theme').title = appState.app.resolvedTheme === 'dark' ? 'Mudar para tema claro' : 'Mudar para tema escuro';
    updateRailState();
  }

  function renderBookmarksBar() {
    const bar = $('#bookmarks-bar');
    const items = $('#bookmarks-bar-items');
    bar.classList.toggle('is-hidden', !appState.settings.showBookmarksBar);
    if (!appState.bookmarks.length) {
      items.innerHTML = `<span class="bookmarks-empty">${icon('star')} Salve páginas com Ctrl+D e elas aparecem aqui.</span>`;
      return;
    }
    items.innerHTML = appState.bookmarks.slice(0, 60).map((bookmark) => {
      const favicon = bookmark.favicon
        ? `<img src="${esc(bookmark.favicon)}" alt="" data-favicon data-row-initial="${esc(initialFromUrl(bookmark.url))}">`
        : esc(initialFromUrl(bookmark.url));
      return `<button type="button" class="bookmark-chip" data-bookmark-open="${esc(bookmark.id)}" title="${esc(bookmark.title)}\n${esc(bookmark.url)}">
        <span class="bookmark-chip-fav">${favicon}</span><span class="bookmark-chip-title">${esc(bookmark.title)}</span>
      </button>`;
    }).join('');
  }

  function updateRailState() {
    const tabsButton = $('#btn-tabs');
    tabsButton.classList.toggle('is-active', !collapsedDock);
    tabsButton.setAttribute('aria-pressed', String(!collapsedDock));
    tabsButton.title = collapsedDock ? 'Mostrar abas' : 'Recolher abas';
    for (const button of $$('[data-panel]')) {
      const active = button.dataset.panel === openPanelName;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    }
  }

  /* ───────────────────────────── Side panels ───────────────────────────── */

  function emptyState(iconName, title, text) {
    return `<div class="empty-state"><span class="empty-state-icon">${icon(iconName)}</span><h3>${esc(title)}</h3><p>${esc(text)}</p></div>`;
  }

  function rowFaviconMarkup(url, title, favicon = '') {
    const inner = favicon
      ? `<img src="${esc(favicon)}" alt="" data-favicon data-row-initial="${esc(initialFromUrl(url))}">`
      : esc(initialFor(title || getHost(url)));
    return `<span class="row-favicon">${inner}</span>`;
  }

  function renderBookmarksPanel() {
    const active = currentActiveTab();
    const isWeb = Boolean(active && isWebUrl(active.url));
    const bookmarked = Boolean(active && appState.bookmarks.some((bookmark) => bookmark.url === active.url));
    let html = `<div class="panel-toolbar">
      <button type="button" class="btn btn-primary btn-sm" data-panel-action="add-bookmark-current">${icon(bookmarked ? 'star-filled' : 'plus')} ${bookmarked ? 'Remover dos favoritos' : 'Favoritar aba atual'}</button>
    </div>`;
    if (!isWeb) html += '<p class="panel-note">Abra uma página da web para adicioná-la aos favoritos.</p>';
    if (!appState.bookmarks.length) {
      return html + emptyState('bookmark', 'Sua coleção começa aqui', 'Use Ctrl+D ou a estrela na barra de endereço para guardar as páginas que você gosta.');
    }
    html += appState.bookmarks.map((bookmark) => `
      <div class="panel-row">
        <button type="button" class="row-main" data-panel-action="open-url" data-url="${esc(bookmark.url)}" title="${esc(bookmark.url)}">
          ${rowFaviconMarkup(bookmark.url, bookmark.title, bookmark.favicon)}
          <span class="row-text"><span class="row-title">${esc(bookmark.title)}</span><span class="row-sub">${esc(getHost(bookmark.url))}</span></span>
        </button>
        <span class="row-actions">
          <button type="button" class="row-action" data-panel-action="edit-bookmark" data-id="${esc(bookmark.id)}" aria-label="Editar favorito" title="Editar favorito">${icon('edit')}</button>
          <button type="button" class="row-action danger" data-panel-action="remove-bookmark" data-id="${esc(bookmark.id)}" aria-label="Remover favorito" title="Remover favorito">${icon('trash')}</button>
        </span>
      </div>`).join('');
    return html;
  }

  function renderHistoryPanel() {
    let html = '';
    if (appState.history.length) {
      html += `<div class="panel-toolbar"><button type="button" class="btn btn-danger btn-sm" data-panel-action="clear-history">${icon('trash')} Limpar histórico</button></div>`;
      html += appState.history.slice(0, 300).map((entry) => `
        <div class="panel-row">
          <button type="button" class="row-main" data-panel-action="open-url" data-url="${esc(entry.url)}" title="${esc(entry.url)}">
            ${rowFaviconMarkup(entry.url, entry.title)}
            <span class="row-text"><span class="row-title">${esc(entry.title)}</span><span class="row-sub">${esc(getHost(entry.url))} · ${esc(formatRelative(entry.visitedAt))}</span></span>
          </button>
          <span class="row-actions">
            <button type="button" class="row-action danger" data-panel-action="remove-history" data-id="${esc(entry.id)}" aria-label="Remover do histórico" title="Remover do histórico">${icon('x')}</button>
          </span>
        </div>`).join('');
      return html;
    }
    return emptyState('history', 'Nenhuma visita recente', 'As páginas que você abrir aparecem aqui, somente neste computador, para você encontrar o caminho de volta.');
  }

  function renderNotesPanel() {
    let html = `<div class="panel-toolbar">
      <button type="button" class="btn btn-primary btn-sm" data-panel-action="new-note">${icon('plus')} Nova nota</button>
    </div>`;
    if (!appState.notes.length) {
      return html + emptyState('notes', 'Um bloco de notas sempre à mão', 'Guarde ideias, trechos e lembretes e vincule uma nota à página em que você estava.');
    }
    html += appState.notes.map((note) => `
      <article class="note-card" data-note-id="${esc(note.id)}">
        <div class="note-card-head">
          <span class="note-title">${esc(note.title)}</span>
          <span class="row-actions">
            <button type="button" class="row-action" data-panel-action="edit-note" data-id="${esc(note.id)}" aria-label="Editar nota" title="Editar nota">${icon('edit')}</button>
            <button type="button" class="row-action danger" data-panel-action="delete-note" data-id="${esc(note.id)}" aria-label="Excluir nota" title="Excluir nota">${icon('trash')}</button>
          </span>
        </div>
        ${note.body ? `<p class="note-body">${esc(note.body)}</p>` : ''}
        <div class="note-meta">
          <span>${esc(formatRelative(note.updatedAt))}</span>
          ${note.url ? `<button type="button" class="note-link" data-panel-action="open-url" data-url="${esc(note.url)}" title="${esc(note.url)}">${icon('external')} ${esc(getHost(note.url))}</button>` : ''}
        </div>
      </article>`).join('');
    return html;
  }

  function renderReadingPanel() {
    const active = currentActiveTab();
    let html = `<div class="panel-toolbar">
      <button type="button" class="btn btn-primary btn-sm" data-panel-action="add-reading" ${!active || !isWebUrl(active.url) ? 'disabled' : ''}>${icon('plus')} Adicionar aba atual</button>
    </div>`;
    if (!appState.readingList.length) {
      return html + emptyState('reading', 'Leia quando quiser', 'Guarde páginas longas para depois. Elas ficam aqui, sem pressa.');
    }
    const items = [...appState.readingList].sort((a, b) => Number(a.read) - Number(b.read) || Date.parse(b.addedAt) - Date.parse(a.addedAt));
    html += items.map((item) => `
      <div class="panel-row">
        <button type="button" class="row-main" data-panel-action="open-url" data-url="${esc(item.url)}" title="${esc(item.url)}">
          ${rowFaviconMarkup(item.url, item.title)}
          <span class="row-text"><span class="row-title ${item.read ? 'is-read' : ''}">${esc(item.title)}</span><span class="row-sub">${esc(getHost(item.url))} · ${esc(formatRelative(item.addedAt))}</span></span>
        </button>
        <span class="row-actions">
          <button type="button" class="row-action ${item.read ? 'is-on' : ''}" data-panel-action="toggle-reading" data-id="${esc(item.id)}" aria-label="${item.read ? 'Marcar como não lido' : 'Marcar como lido'}" title="${item.read ? 'Marcar como não lido' : 'Marcar como lido'}">${icon('check')}</button>
          <button type="button" class="row-action danger" data-panel-action="remove-reading" data-id="${esc(item.id)}" aria-label="Remover da lista de leitura" title="Remover da lista de leitura">${icon('trash')}</button>
        </span>
      </div>`).join('');
    return html;
  }

  function renderDownloadsPanel() {
    let html = '';
    if (!appState.downloads.length) {
      return emptyState('download', 'Nenhum download ainda', 'Os arquivos baixados pelo navegador aparecem aqui com o progresso e o atalho para a pasta.');
    }
    if (appState.downloads.some((item) => item.state !== 'progressing')) {
      html += `<div class="panel-toolbar"><button type="button" class="btn btn-sm" data-panel-action="clear-downloads">${icon('trash')} Limpar concluídos</button></div>`;
    }
    html += appState.downloads.map((item) => {
      const percent = item.totalBytes > 0 ? Math.max(0, Math.min(100, Math.round((item.receivedBytes / item.totalBytes) * 100))) : 0;
      const active = item.state === 'progressing';
      const size = item.totalBytes > 0
        ? `${formatBytes(item.receivedBytes)} de ${formatBytes(item.totalBytes)}`
        : formatBytes(item.receivedBytes);
      return `
        <article class="download-card">
          <div class="download-card-top">
            <span class="download-icon">${icon('download')}</span>
            <span class="download-copy">
              <span class="download-name" title="${esc(item.filename)}">${esc(item.filename)}</span>
              <span class="download-meta">${esc(getHost(item.url))} · ${esc(size)}</span>
            </span>
            <span class="download-badge is-${esc(item.state)}">${esc(DOWNLOAD_LABELS[item.state] ?? item.state)}</span>
          </div>
          ${active ? `<div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${percent}"><span style="width:${item.totalBytes > 0 ? percent : 35}%"></span></div>` : ''}
          ${!active ? `<div class="download-actions"><button type="button" class="btn btn-sm btn-ghost" data-panel-action="open-download" data-id="${esc(item.id)}">${icon('external')} Mostrar arquivo</button></div>` : ''}
        </article>`;
    }).join('');
    return html;
  }

  function renderWorkspacesPanel() {
    let html = `<div class="panel-toolbar">
      <button type="button" class="btn btn-primary btn-sm" data-panel-action="new-workspace">${icon('plus')} Novo espaço</button>
    </div>
    <p class="panel-note">Separe contextos diferentes em espaços de trabalho. Cada um mantém suas próprias abas e pilhas.</p>`;
    html += appState.workspaces.map((workspace) => {
      const count = workspaceTabs(workspace.id).length;
      const active = workspace.id === appState.activeWorkspaceId;
      return `
        <article class="workspace-card ${active ? 'is-active' : ''}">
          <span class="workspace-dot" style="background:${esc(workspace.color)}"></span>
          <span class="workspace-card-copy">
            <span class="workspace-card-name">${esc(workspace.name)}</span>
            <span class="workspace-card-meta">${count} ${count === 1 ? 'aba' : 'abas'}${active ? ' · em uso' : ''}</span>
          </span>
          <span class="workspace-card-actions">
            ${active ? '<span class="active-pill">Ativo</span>' : `<button type="button" class="row-action" data-panel-action="switch-workspace" data-id="${esc(workspace.id)}" aria-label="Ir para ${esc(workspace.name)}" title="Ir para este espaço">${icon('arrow-right')}</button>`}
            <button type="button" class="row-action" data-panel-action="rename-workspace" data-id="${esc(workspace.id)}" aria-label="Renomear espaço" title="Renomear espaço">${icon('edit')}</button>
            <button type="button" class="row-action danger" data-panel-action="delete-workspace" data-id="${esc(workspace.id)}" aria-label="Excluir espaço" title="Excluir espaço" ${appState.workspaces.length <= 1 ? 'disabled' : ''}>${icon('trash')}</button>
          </span>
        </article>`;
    }).join('');
    return html;
  }

  const PANEL_RENDERERS = {
    bookmarks: renderBookmarksPanel,
    history: renderHistoryPanel,
    notes: renderNotesPanel,
    reading: renderReadingPanel,
    downloads: renderDownloadsPanel,
    workspaces: renderWorkspacesPanel,
  };

  function panelSignature(name) {
    switch (name) {
      case 'bookmarks': return JSON.stringify(appState.bookmarks);
      case 'history': return JSON.stringify(appState.history);
      case 'notes': return JSON.stringify(appState.notes);
      case 'reading': return JSON.stringify(appState.readingList);
      case 'downloads': return JSON.stringify(appState.downloads);
      case 'workspaces': return JSON.stringify([appState.workspaces, appState.activeWorkspaceId, appState.tabs.map((tab) => [tab.id, tab.workspaceId])]);
      default: return '';
    }
  }

  function renderPanel(force = false) {
    const dock = $('#panel-dock');
    const body = $('#panel-body');
    if (!openPanelName || !PANEL_TITLES[openPanelName]) {
      dock.hidden = true;
      body.innerHTML = '';
      lastPanelSignature = null;
      lastRenderedPanel = null;
      return;
    }
    dock.hidden = false;
    $('#panel-title').textContent = PANEL_TITLES[openPanelName];
    const signature = panelSignature(openPanelName);
    if (!force && signature === lastPanelSignature) return;
    const samePanel = lastRenderedPanel === openPanelName;
    const oldScroll = samePanel ? body.scrollTop : 0;
    body.innerHTML = PANEL_RENDERERS[openPanelName]?.() ?? '';
    body.scrollTop = oldScroll;
    lastPanelSignature = signature;
    lastRenderedPanel = openPanelName;
  }

  function setPanel(name, { toggle = true } = {}) {
    if (!PANEL_TITLES[name]) return;
    if (toggle && openPanelName === name) openPanelName = null;
    else openPanelName = name;
    try { localStorage.setItem('vnn.openPanel', openPanelName ?? ''); } catch { /* armazenamento indisponível */ }
    lastPanelSignature = null;
    lastRenderedPanel = null;
    renderPanel(true);
    updateRailState();
  }

  /* ───────────────────────────── Generic dialogs ───────────────────────────── */

  function closeActiveModal(value) {
    const modal = activeModal;
    if (!modal || modal.closed) return;
    modal.closed = true;
    activeModal = null;
    $('#modal-root').innerHTML = '';
    syncOverlayMode();
    modal.resolve(value);
  }

  /**
   * Opens a form dialog. Resolves with the value passed to close()/onSubmit,
   * true for a plain confirmation, or null/false when cancelled.
   */
  function showDialog({ title, description = '', bodyHtml = '', submitLabel = 'Salvar', cancelLabel = 'Cancelar', danger = false, wide = false, showCancel = true, onSubmit = null, onCancel = null }) {
    if (palette) closePalette();
    closeContextMenu();
    if (activeModal) closeActiveModal(null);
    return new Promise((resolve) => {
      const root = $('#modal-root');
      const modal = { closed: false, resolve, onSubmit, onCancel };
      activeModal = modal;
      root.innerHTML = `
        <div class="overlay-backdrop modal-backdrop" data-modal-backdrop>
          <section class="modal-card ${wide ? 'is-wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="modal-title">
            <header class="modal-head">
              <div class="modal-head-copy">
                <h2 class="modal-title" id="modal-title">${esc(title)}</h2>
                ${description ? `<p class="modal-desc">${esc(description)}</p>` : ''}
              </div>
              <button type="button" class="icon-btn" data-modal-cancel aria-label="Fechar diálogo" title="Fechar">${icon('x')}</button>
            </header>
            <form class="modal-form" id="modal-form" novalidate>
              <div class="modal-body" id="modal-body">${bodyHtml}</div>
              <footer class="modal-foot">
                ${showCancel ? `<button type="button" class="btn btn-ghost" data-modal-cancel>${esc(cancelLabel)}</button>` : ''}
                <button type="submit" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" id="modal-submit">${esc(onSubmit ? submitLabel : (cancelLabel || 'Fechar'))}</button>
              </footer>
            </form>
          </section>
        </div>`;
      syncOverlayMode();

      const cancel = () => {
        if (modal.closed) return;
        if (typeof modal.onCancel === 'function') modal.onCancel();
        closeActiveModal(modalsDefaultValue(modal));
      };
      root.querySelectorAll('[data-modal-cancel]').forEach((button) => button.addEventListener('click', cancel));
      root.querySelector('[data-modal-backdrop]')?.addEventListener('mousedown', (event) => {
        if (event.target === event.currentTarget) cancel();
      });
      root.querySelector('form')?.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!modal.onSubmit) {
          closeActiveModal(true);
          return;
        }
        const submit = $('#modal-submit');
        submit.disabled = true;
        try {
          const result = await modal.onSubmit(new FormData(event.currentTarget), (value) => closeActiveModal(value));
          if (result !== undefined) {
            if (result && typeof result === 'object' && result.keepOpen) {
              submit.disabled = false;
              return;
            }
            closeActiveModal(result);
          }
        } catch (error) {
          submit.disabled = false;
          showToast(cleanError(error), 'error');
        }
      });

      const focusable = root.querySelector('[autofocus], input:not([type=hidden]), textarea, select, button:not([data-modal-cancel])');
      requestAnimationFrame(() => {
        focusable?.focus();
        if (focusable && typeof focusable.select === 'function' && focusable.tagName === 'INPUT') focusable.select();
      });
    });
  }

  function modalsDefaultValue(modal) {
    return typeof modal.onSubmit === 'function' ? null : false;
  }

  function confirmDialog(title, message, confirmLabel = 'Confirmar', danger = true) {
    return showDialog({
      title,
      bodyHtml: `<p class="modal-desc" style="margin:0 0 4px">${esc(message)}</p>`,
      submitLabel: confirmLabel,
      danger,
    }).then((value) => value === true);
  }

  function promptDialog({ title, description = '', label, initial = '', placeholder = '', submitLabel = 'Salvar' }) {
    return showDialog({
      title,
      description,
      submitLabel,
      bodyHtml: `<div class="field"><label class="field-label" for="prompt-value">${esc(label)}</label><input class="field-input" id="prompt-value" name="value" type="text" maxlength="48" autocomplete="off" spellcheck="false" value="${esc(initial)}" placeholder="${esc(placeholder)}" autofocus></div>`,
      onSubmit: async (data, close) => {
        const value = String(data.get('value') ?? '').trim();
        if (!value) throw new Error('Digite um nome para continuar.');
        close(value);
        return undefined;
      },
    });
  }

  function openNoteDialog(note = null) {
    const active = currentActiveTab();
    const linkedUrl = note?.url || (active && isWebUrl(active.url) ? active.url : '');
    const linkCopy = linkedUrl ? `Vinculada a ${getHost(linkedUrl)}` : 'Sem vínculo com uma página.';
    showDialog({
      title: note ? 'Editar nota' : 'Nova nota',
      description: 'Suas notas ficam salvas apenas neste computador.',
      wide: true,
      submitLabel: note ? 'Salvar alterações' : 'Criar nota',
      bodyHtml: `
        <div class="field"><label class="field-label" for="note-title">Título</label><input class="field-input" id="note-title" name="title" type="text" maxlength="120" value="${esc(note?.title ?? '')}" placeholder="Dê um nome para esta nota" autofocus></div>
        <div class="field"><label class="field-label" for="note-body">Conteúdo</label><textarea class="field-textarea" id="note-body" name="body" maxlength="20000" placeholder="Escreva aqui...">${esc(note?.body ?? '')}</textarea></div>
        <p class="panel-note" style="margin:0">${icon('notes', 'icon-sm')} ${esc(linkCopy)}</p>`,
      onSubmit: async (data) => {
        await runCommand('add-note', {
          id: note?.id ?? null,
          title: String(data.get('title') ?? ''),
          body: String(data.get('body') ?? ''),
          url: linkedUrl,
        });
        showToast(note ? 'Nota atualizada.' : 'Nota criada.', 'success');
        return true;
      },
    }).catch((error) => showToast(cleanError(error), 'error'));
  }

  function openBookmarkDialog(bookmark) {
    showDialog({
      title: 'Editar favorito',
      submitLabel: 'Salvar favorito',
      bodyHtml: `
        <div class="field"><label class="field-label" for="bookmark-title">Nome</label><input class="field-input" id="bookmark-title" name="title" type="text" maxlength="240" value="${esc(bookmark.title)}" autofocus></div>
        <div class="field"><label class="field-label" for="bookmark-url">Endereço</label><input class="field-input" id="bookmark-url" name="url" type="url" value="${esc(bookmark.url)}" spellcheck="false"></div>`,
      onSubmit: async (data) => {
        await runCommand('update-bookmark', {
          id: bookmark.id,
          title: String(data.get('title') ?? ''),
          url: String(data.get('url') ?? '').trim(),
        });
        showToast('Favorito atualizado.', 'success');
        return true;
      },
    }).catch((error) => showToast(cleanError(error), 'error'));
  }

  function openAboutDialog() {
    const { version, electron: electronVersion, chromium: chromiumVersion } = appState.app;
    showDialog({
      title: 'Sobre o VNN Browser',
      showCancel: false,
      submitLabel: 'Fechar',
      wide: true,
      bodyHtml: `
        <div class="about-hero">
          <img src="../pages/logo.svg" alt="">
          <div><h3>VNN Browser</h3><p>Versão ${esc(version)} · navegador desktop open source</p></div>
        </div>
        <p class="about-copy">Um navegador pessoal para organizar abas, espaços de trabalho, notas e descobertas — com uma interface própria, feita para ser entendida e modificada por qualquer pessoa.</p>
        <div class="credit-card">
          <h4>Inspiração e créditos</h4>
          <p>O VNN Browser é inspirado nas ideias de navegação pessoal, abas verticais, pilhas de abas, painéis e espaços de trabalho popularizadas pelo <a href="#" data-external-url="https://vivaldi.com/">Vivaldi Browser</a>. Vivaldi é uma marca da Vivaldi Technologies AS. Este projeto é independente e não é afiliado, patrocinado ou endossado pela Vivaldi, nem inclui código ou ativos proprietários dela.</p>
        </div>
        <div class="credit-card">
          <h4>Software livre de verdade</h4>
          <p>O código do VNN Browser é distribuído sob a licença GNU GPL v3.0 ou posterior. Construído sobre <a href="#" data-external-url="https://www.electronjs.org/">Electron</a> e <a href="#" data-external-url="https://www.chromium.org/">Chromium</a>, com suas próprias licenças de código aberto.</p>
        </div>
        <div class="about-versions">
          <span class="version-chip">Electron ${esc(electronVersion)}</span>
          <span class="version-chip">Chromium ${esc(chromiumVersion)}</span>
        </div>`,
    }).then((value) => {
      if (value === true) return;
    }).catch(() => {});
  }

  /* ───────────────────────────── Command palette ───────────────────────────── */

  function buildPaletteCommands() {
    const active = currentActiveTab();
    const workspace = currentWorkspace();
    const commands = [];
    const add = (group, key, label, iconName, run, shortcut = '', keywords = '') => {
      commands.push({ group, key: `${group}:${key}`, label, icon: iconName, run, shortcut, keywords });
    };
    const closeThen = (fn) => async () => {
      closePalette();
      await fn();
    };

    add('Navegação', 'new-tab', 'Nova aba', 'plus', closeThen(async () => {
      await runCommand('new-tab');
      apiFocusOmnibox();
    }), 'Ctrl T', 'abrir tab');
    add('Navegação', 'new-tab-home', 'Nova aba na página inicial', 'home', closeThen(async () => {
      await runCommand('new-tab', { url: 'vnn://start/' });
      apiFocusOmnibox();
    }), '', 'start inicio');
    add('Navegação', 'reopen-tab', 'Reabrir aba fechada', 'history', closeThen(async () => {
      const result = await runCommand('reopen-tab');
      if (!result?.restored) showToast('Nenhuma aba fechada para reabrir.', 'info');
    }), 'Ctrl Shift T', 'desfazer fechar');
    add('Navegação', 'close-tab', 'Fechar aba atual', 'x', closeThen(() => runCommand('close-tab')), 'Ctrl W', 'fechar');
    add('Navegação', 'settings', 'Abrir configurações', 'sliders', closeThen(() => runCommand('open-settings')), 'Ctrl ,', 'preferencias opcoes aparencia tema');
    add('Navegação', 'import', 'Importar favoritos e histórico de outro navegador', 'download', closeThen(() => runCommand('open-import')), '', 'importar chrome edge brave firefox vivaldi favoritos historico');
    add('Navegação', 'theme', 'Alternar tema claro/escuro', appState.app.resolvedTheme === 'dark' ? 'sun' : 'moon', closeThen(() => runCommand('update-settings', { patch: { theme: appState.app.resolvedTheme === 'dark' ? 'light' : 'dark' } })), '', 'modo escuro claro aparencia');
    add('Navegação', 'devtools', 'Abrir ferramentas de desenvolvedor da página', 'command', closeThen(() => runCommand('devtools')), '', 'devtools inspecionar console');

    add('Aba atual', 'bookmark', appState.bookmarks.some((bookmark) => bookmark.url === active?.url) ? 'Remover aba atual dos favoritos' : 'Adicionar aba atual aos favoritos', 'star', closeThen(async () => {
      const result = await runCommand('toggle-bookmark');
      showToast(result.added ? 'Página adicionada aos favoritos.' : 'Página removida dos favoritos.', result.added ? 'success' : 'info');
    }), 'Ctrl D', 'bookmark salvar');
    add('Aba atual', 'reading', 'Adicionar aba atual à lista de leitura', 'reading', closeThen(async () => {
      await runCommand('add-reading');
      showToast('Página adicionada à lista de leitura.', 'success');
    }), '', 'ler depois');
    add('Aba atual', 'pin', active?.pinned ? 'Desafixar aba atual' : 'Fixar aba atual', active?.pinned ? 'unpin' : 'pin', closeThen(() => runCommand('toggle-pin')), '', 'fixar');
    add('Aba atual', 'split', active?.tileGroupId ? 'Sair da visualização dividida' : 'Dividir a tela com outra aba', 'split', closeThen(async () => {
      const result = await runCommand('toggle-split');
      if (result?.reason === 'not-enough-tabs') showToast('Abra outra aba para dividir a tela.', 'info');
      else showToast(result?.split ? 'Visualização dividida ativada.' : 'Visualização dividida encerrada.', 'info');
    }), '', 'tiling lado a lado split');
    add('Aba atual', 'stack', 'Criar uma pilha com a aba atual', 'stack', closeThen(async () => {
      if (active?.stackId) { showToast('Esta aba já está em uma pilha.', 'info'); return; }
      const name = await promptDialog({ title: 'Nova pilha', description: 'Dê um nome para agrupar abas relacionadas.', label: 'Nome da pilha', initial: 'Nova pilha' });
      if (name) await runCommand('create-stack', { tabId: active?.id, name });
    }), '', 'grupo agrupar');
    add('Aba atual', 'note', 'Criar nota vinculada à aba atual', 'notes', closeThen(() => { openNoteDialog(); }), '', 'anotacao');

    add('Painéis', 'bookmarks', 'Abrir painel de favoritos', 'bookmark', closeThen(() => setPanel('bookmarks', { toggle: false })), 'Ctrl B', 'bookmarks');
    add('Painéis', 'workspaces', 'Abrir painel de espaços de trabalho', 'layers', closeThen(() => setPanel('workspaces', { toggle: false })), '', 'workspace');
    add('Painéis', 'history', 'Abrir painel de histórico', 'history', closeThen(() => setPanel('history', { toggle: false })), 'Ctrl H', 'visitas');
    add('Painéis', 'notes', 'Abrir painel de notas', 'notes', closeThen(() => setPanel('notes', { toggle: false })), '', 'anotacoes');
    add('Painéis', 'reading', 'Abrir painel da lista de leitura', 'reading', closeThen(() => setPanel('reading', { toggle: false })), '', 'ler depois');
    add('Painéis', 'downloads', 'Abrir painel de downloads', 'download', closeThen(() => setPanel('downloads', { toggle: false })), 'Ctrl J', 'baixados');

    add('Espaços de trabalho', 'new-workspace', 'Criar novo espaço de trabalho', 'plus', closeThen(async () => {
      const name = await promptDialog({ title: 'Novo espaço de trabalho', description: 'Agrupe abas por assunto, projeto ou momento.', label: 'Nome do espaço', initial: '', placeholder: 'Ex.: Estudos' });
      if (name) await runCommand('create-workspace', { name });
    }), '', 'workspace');
    for (const item of appState.workspaces) {
      if (item.id === appState.activeWorkspaceId) continue;
      add('Espaços de trabalho', `ws-${item.id}`, `Ir para o espaço: ${item.name}`, 'layers', closeThen(() => runCommand('switch-workspace', { id: item.id })), '', 'workspace');
    }

    const tabs = workspaceTabs().filter((tab) => tab.id !== appState.activeTabId);
    for (const tab of tabs.slice(0, 60)) {
      add('Abas abertas', `tab-${tab.id}`, tab.title, isInternalUrl(tab.url) ? 'home' : 'globe', closeThen(() => runCommand('activate-tab', { tabId: tab.id })), '', `${tab.title} ${tab.url}`);
    }
    add('VNN Browser', 'about', 'Sobre o VNN Browser, licença e créditos', 'info', closeThen(() => { openAboutDialog(); }), '', 'creditos vivaldi versao');
    return commands;
  }

  function paletteFilteredItems() {
    if (!palette) return [];
    const words = normalizeText(palette.query).split(/\s+/).filter(Boolean);
    if (!words.length) return palette.commands;
    return palette.commands.filter((command) => {
      const haystack = normalizeText(`${command.label} ${command.group} ${command.keywords}`);
      return words.every((word) => haystack.includes(word));
    });
  }

  function renderPaletteList() {
    if (!palette) return;
    const list = $('#palette-list');
    if (!list) return;
    const filtered = paletteFilteredItems();
    palette.filtered = filtered;
    palette.selected = filtered.length ? Math.max(0, Math.min(palette.selected, filtered.length - 1)) : -1;
    if (!filtered.length) {
      list.innerHTML = `<div class="palette-empty">Nenhum comando combina com “${esc(palette.query)}”.</div>`;
      return;
    }
    let html = '';
    let previousGroup = '';
    filtered.forEach((command, index) => {
      if (command.group !== previousGroup) {
        if (previousGroup) html += '<div style="height:4px"></div>';
        html += `<div class="palette-group-label">${esc(command.group)}</div>`;
        previousGroup = command.group;
      }
      html += `<button type="button" class="palette-item ${index === palette.selected ? 'is-selected' : ''}" role="option" aria-selected="${index === palette.selected}" data-palette-index="${index}">
        <span class="palette-icon">${icon(command.icon)}</span>
        <span class="palette-item-label">${esc(command.label)}</span>
        ${command.shortcut ? `<span class="palette-item-shortcut">${esc(command.shortcut)}</span>` : ''}
      </button>`;
    });
    list.innerHTML = html;
    list.querySelector('.palette-item.is-selected')?.scrollIntoView({ block: 'nearest' });
  }

  function refreshPaletteCommands() {
    if (!palette) return;
    const previousKey = palette.filtered[palette.selected]?.key;
    palette.commands = buildPaletteCommands();
    palette.filtered = paletteFilteredItems();
    const preservedIndex = previousKey ? palette.filtered.findIndex((command) => command.key === previousKey) : -1;
    palette.selected = preservedIndex >= 0 ? preservedIndex : (palette.filtered.length ? 0 : -1);
    renderPaletteList();
  }

  async function executePaletteIndex(index) {
    if (!palette) return;
    const command = palette.filtered[index];
    if (!command) return;
    try {
      await command.run();
    } catch (error) {
      showToast(cleanError(error), 'error');
    }
  }

  function openPalette() {
    if (palette) {
      closePalette();
      return;
    }
    if (activeModal) closeActiveModal(null);
    closeContextMenu();
    const root = $('#palette-root');
    root.innerHTML = `
      <div class="overlay-backdrop palette-backdrop" data-palette-backdrop>
        <section class="command-palette" role="dialog" aria-modal="true" aria-label="Comandos rápidos">
          <div class="palette-search">
            ${icon('command')}
            <input type="text" class="palette-input" id="palette-input" placeholder="Digite um comando ou o nome de uma aba..." autocomplete="off" spellcheck="false" aria-label="Buscar comandos" aria-controls="palette-list">
            <kbd class="palette-esc">Esc</kbd>
          </div>
          <div class="palette-list" id="palette-list" role="listbox" aria-label="Comandos disponíveis"></div>
          <footer class="palette-footer"><span><kbd>↑</kbd> <kbd>↓</kbd> navegar</span><span><kbd>Enter</kbd> executar</span><span><kbd>Esc</kbd> fechar</span></footer>
        </section>
      </div>`;
    palette = { query: '', commands: buildPaletteCommands(), filtered: [], selected: 0 };
    syncOverlayMode();
    renderPaletteList();
    const input = $('#palette-input');
    input.addEventListener('input', () => {
      if (!palette) return;
      palette.query = input.value;
      palette.selected = 0;
      renderPaletteList();
    });
    input.addEventListener('keydown', (event) => {
      if (!palette) return;
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        palette.selected = (palette.selected + 1) % Math.max(1, palette.filtered.length);
        renderPaletteList();
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        palette.selected = (palette.selected - 1 + Math.max(1, palette.filtered.length)) % Math.max(1, palette.filtered.length);
        renderPaletteList();
      } else if (event.key === 'Enter') {
        event.preventDefault();
        executePaletteIndex(palette.selected);
      }
    });
    root.querySelector('[data-palette-backdrop]')?.addEventListener('mousedown', (event) => {
      if (event.target === event.currentTarget) closePalette();
    });
    $('#palette-list').addEventListener('click', (event) => {
      const item = event.target.closest('[data-palette-index]');
      if (item) executePaletteIndex(Number(item.dataset.paletteIndex));
    });
    requestAnimationFrame(() => input.focus());
  }

  function closePalette() {
    if (!palette) return;
    palette = null;
    $('#palette-root').innerHTML = '';
    syncOverlayMode();
  }

  function apiFocusOmnibox() {
    focusOmnibox();
  }

  function focusOmnibox() {
    const input = $('#omnibox');
    omniboxDirty = false;
    input.focus();
    input.select();
  }

  /* ───────────────────────────── Context menus ───────────────────────────── */

  function closeContextMenu() {
    if (!contextItems) return;
    contextItems = null;
    $('#context-menu-root').innerHTML = '';
    syncOverlayMode();
  }

  function showContextMenu(x, y, items) {
    if (palette) closePalette();
    if (activeModal) closeActiveModal(null);
    contextItems = items;
    const root = $('#context-menu-root');
    let html = '';
    items.forEach((item, index) => {
      if (item.separator) {
        html += '<div class="context-separator"></div>';
      } else if (item.heading) {
        html += `<div class="context-label">${esc(item.heading)}</div>`;
      } else {
        html += `<button type="button" class="context-item ${item.danger ? 'danger' : ''}" role="menuitem" data-context-index="${index}">
          ${icon(item.icon || 'more')}<span>${esc(item.label)}</span>${item.shortcut ? `<span class="context-item-short">${esc(item.shortcut)}</span>` : ''}
        </button>`;
      }
    });
    root.innerHTML = `<div class="context-menu" role="menu" style="left:${Math.round(x)}px;top:${Math.round(y)}px">${html}</div>`;
    const menu = root.querySelector('.context-menu');
    const rect = menu.getBoundingClientRect();
    const left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8));
    const top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8));
    menu.style.left = `${left}px`;
    menu.style.top = `${top}px`;
    syncOverlayMode();
  }

  async function runContextItem(index) {
    const item = contextItems?.[index];
    if (!item?.run) return;
    closeContextMenu();
    try {
      await item.run();
    } catch (error) {
      showToast(cleanError(error), 'error');
    }
  }

  function showTabContextMenu(tabId, x, y) {
    const tab = appState.tabs.find((item) => item.id === tabId);
    if (!tab) return;
    const active = currentActiveTab();
    const workspaceStacks = appState.stacks.filter((stack) => stack.workspaceId === tab.workspaceId);
    const items = [];
    if (tab.id !== active?.id) {
      items.push({ label: 'Ativar esta aba', icon: 'arrow-right', run: () => runCommand('activate-tab', { tabId }) });
      items.push({ separator: true });
    }
    items.push({
      label: tab.pinned ? 'Desafixar aba' : 'Fixar aba',
      icon: tab.pinned ? 'unpin' : 'pin',
      run: () => runCommand('toggle-pin', { tabId }),
    });
    if (tab.id === active?.id) {
      items.push({
        label: active.tileGroupId ? 'Sair da visualização dividida' : 'Dividir tela com a próxima aba',
        icon: 'split',
        run: async () => {
          const result = await runCommand('toggle-split', { tabId });
          if (result?.reason === 'not-enough-tabs') showToast('Abra outra aba para dividir a tela.', 'info');
        },
      });
    } else {
      items.push({
        label: 'Lado a lado com a aba ativa',
        icon: 'split',
        run: () => runCommand('split-with', { tabId }),
      });
    }
    items.push({ separator: true });
    if (tab.stackId) {
      items.push({ label: 'Remover da pilha', icon: 'stack', run: () => runCommand('assign-stack', { tabId, stackId: null }) });
    } else {
      items.push({
        label: 'Criar nova pilha com esta aba…',
        icon: 'stack',
        run: async () => {
          const name = await promptDialog({ title: 'Nova pilha', description: 'Dê um nome para agrupar abas relacionadas.', label: 'Nome da pilha', initial: 'Nova pilha' });
          if (name) await runCommand('create-stack', { tabId, name });
        },
      });
    }
    const possibleStacks = workspaceStacks.filter((stack) => stack.id !== tab.stackId);
    if (possibleStacks.length) {
      items.push({ heading: tab.stackId ? 'Mover para outra pilha' : 'Adicionar a uma pilha' });
      for (const stack of possibleStacks) {
        items.push({
          label: stack.name,
          icon: 'stack',
          run: () => runCommand('assign-stack', { tabId, stackId: stack.id }),
        });
      }
    }
    items.push({ separator: true });
    items.push({
      label: 'Fechar aba',
      icon: 'x',
      danger: true,
      shortcut: 'Ctrl W',
      run: () => runCommand('close-tab', { tabId }),
    });
    showContextMenu(x, y, items);
  }

  function showStackContextMenu(stackId, x, y) {
    const stack = appState.stacks.find((item) => item.id === stackId);
    if (!stack) return;
    showContextMenu(x, y, [
      { label: stack.collapsed ? 'Expandir pilha' : 'Recolher pilha', icon: 'chevron-down', run: () => runCommand('toggle-stack', { stackId }) },
      {
        label: 'Renomear pilha…',
        icon: 'edit',
        run: async () => {
          const name = await promptDialog({ title: 'Renomear pilha', label: 'Nome da pilha', initial: stack.name, submitLabel: 'Renomear' });
          if (name) await runCommand('rename-stack', { stackId, name });
        },
      },
      { separator: true },
      { label: 'Desfazer pilha', icon: 'trash', danger: true, run: async () => { if (await confirmDialog('Desfazer pilha', `As abas de “${stack.name}” continuarão abertas, mas deixarão de ficar agrupadas.`, 'Desfazer pilha')) await runCommand('delete-stack', { stackId }); } },
    ]);
  }

  /* ───────────────────────────── Panel & toolbar actions ───────────────────────────── */

  function findBookmark(id) {
    return appState.bookmarks.find((bookmark) => bookmark.id === id);
  }

  async function handlePanelAction(action, element, event) {
    const id = element.dataset.id;
    switch (action) {
      case 'add-bookmark-current': {
        const result = await runCommand('toggle-bookmark');
        showToast(result.added ? 'Página adicionada aos favoritos.' : 'Página removida dos favoritos.', result.added ? 'success' : 'info');
        break;
      }
      case 'edit-bookmark': {
        const bookmark = findBookmark(id);
        if (bookmark) openBookmarkDialog(bookmark);
        break;
      }
      case 'remove-bookmark':
        await runCommand('remove-bookmark', { id });
        break;
      case 'open-url':
        await runCommand('navigate-url', { url: element.dataset.url, newTab: event.ctrlKey || event.metaKey });
        break;
      case 'remove-history':
        await runCommand('remove-history', { id });
        break;
      case 'clear-history':
        if (await confirmDialog('Limpar todo o histórico?', 'Essa ação remove todas as visitas salvas localmente e não pode ser desfeita.', 'Limpar histórico')) {
          await runCommand('clear-history');
          showToast('Histórico limpo.', 'success');
        }
        break;
      case 'new-note':
        openNoteDialog();
        break;
      case 'edit-note': {
        const note = appState.notes.find((item) => item.id === id);
        if (note) openNoteDialog(note);
        break;
      }
      case 'delete-note':
        if (await confirmDialog('Excluir esta nota?', 'O conteúdo será removido deste computador e não poderá ser recuperado.', 'Excluir nota')) {
          await runCommand('delete-note', { id });
          showToast('Nota excluída.', 'success');
        }
        break;
      case 'add-reading': {
        const item = await runCommand('add-reading');
        showToast('Página adicionada à lista de leitura.', 'success');
        if (item?.id) { /* a lista é atualizada pelo estado enviado do processo principal */ }
        break;
      }
      case 'remove-reading':
        await runCommand('remove-reading', { id });
        break;
      case 'toggle-reading':
        await runCommand('toggle-reading', { id });
        break;
      case 'clear-downloads':
        await runCommand('clear-downloads');
        break;
      case 'open-download':
        await runCommand('open-download', { id });
        break;
      case 'new-workspace': {
        const name = await promptDialog({ title: 'Novo espaço de trabalho', description: 'Agrupe abas por assunto, projeto ou momento.', label: 'Nome do espaço', placeholder: 'Ex.: Estudos' });
        if (name) await runCommand('create-workspace', { name });
        break;
      }
      case 'switch-workspace':
        await runCommand('switch-workspace', { id });
        break;
      case 'rename-workspace': {
        const workspace = appState.workspaces.find((item) => item.id === id);
        if (!workspace) break;
        const name = await promptDialog({ title: 'Renomear espaço', label: 'Nome do espaço', initial: workspace.name, submitLabel: 'Renomear' });
        if (name) await runCommand('rename-workspace', { id, name });
        break;
      }
      case 'delete-workspace': {
        const workspace = appState.workspaces.find((item) => item.id === id);
        if (!workspace) break;
        const count = workspaceTabs(id).length;
        const confirmed = await confirmDialog('Excluir espaço de trabalho?', `“${workspace.name}” e suas ${count} ${count === 1 ? 'aba' : 'abas'} serão removidos. Essa ação não pode ser desfeita.`, 'Excluir espaço');
        if (confirmed) await runCommand('delete-workspace', { id });
        break;
      }
      default:
        break;
    }
  }

  async function handleToolbarCommand(type, payload = {}) {
    try {
      return await runCommand(type, payload);
    } catch (error) {
      showToast(cleanError(error), 'error');
      return undefined;
    }
  }

  /* ───────────────────────────── App state application & bindings ───────────────────────────── */

  function applyState(nextState) {
    if (!nextState) return;
    appState = nextState;
    applyAppearance();
    renderTabs();
    renderToolbar();
    renderBookmarksBar();
    renderPanel();
    if (palette) refreshPaletteCommands();
    if (activeModal && activeModal.refresh) activeModal.refresh();
  }

  function updateDockButtonState() {
    $('#app').classList.toggle('dock-collapsed', collapsedDock);
    updateRailState();
  }

  function setupResizeReporter() {
    const host = $('#content-host');
    let pending = false;
    const report = () => {
      pending = false;
      const rect = host.getBoundingClientRect();
      api.setContentBounds({
        x: Math.round(rect.x),
        y: Math.round(rect.y),
        width: Math.max(0, Math.floor(rect.width)),
        height: Math.max(0, Math.floor(rect.height)),
      });
    };
    const schedule = () => {
      if (pending) return;
      pending = true;
      requestAnimationFrame(report);
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(host);
    window.addEventListener('resize', schedule);
    applyState = ((original) => (state) => {
      original(state);
      schedule();
    })(applyState);
    schedule();
  }

  function bindEvents() {
    $('#btn-new-tab').addEventListener('click', async () => {
      await handleToolbarCommand('new-tab');
      focusOmnibox();
    });
    $('#btn-new-workspace').addEventListener('click', async () => {
      const name = await promptDialog({ title: 'Novo espaço de trabalho', description: 'Agrupe abas por assunto, projeto ou momento.', label: 'Nome do espaço', placeholder: 'Ex.: Estudos' });
      if (name) await handleToolbarCommand('create-workspace', { name });
    });
    $('#workspace-select').addEventListener('change', async (event) => {
      await handleToolbarCommand('switch-workspace', { id: event.currentTarget.value });
    });

    const setDockCollapsed = (value) => {
      collapsedDock = Boolean(value);
      try { localStorage.setItem('vnn.dockCollapsed', collapsedDock ? '1' : '0'); } catch { /* ignore */ }
      updateDockButtonState();
    };
    $('#btn-tabs').addEventListener('click', () => setDockCollapsed(!collapsedDock));
    $('#btn-collapse-dock').addEventListener('click', () => setDockCollapsed(true));

    for (const button of $$('[data-panel]')) {
      button.addEventListener('click', () => setPanel(button.dataset.panel));
    }
    $('#btn-close-panel').addEventListener('click', () => setPanel(openPanelName, { toggle: false }));
    $('#panel-body').addEventListener('click', (event) => {
      const button = event.target.closest('[data-panel-action]');
      if (!button || button.disabled) return;
      handlePanelAction(button.dataset.panelAction, button, event).catch((error) => showToast(cleanError(error), 'error'));
    });

    $('#btn-theme').addEventListener('click', async () => {
      const next = appState.app.resolvedTheme === 'dark' ? 'light' : 'dark';
      await handleToolbarCommand('update-settings', { patch: { theme: next } });
      showToast(next === 'dark' ? 'Tema escuro ativado.' : 'Tema claro ativado.', 'info', 1800);
    });
    $('#btn-settings').addEventListener('click', () => handleToolbarCommand('open-settings'));
    $('#btn-about').addEventListener('click', () => openAboutDialog());

    $('#btn-new-stack').addEventListener('click', async () => {
      const active = currentActiveTab();
      if (!active) return;
      if (active.stackId) { showToast('Esta aba já está em uma pilha. Use o botão direito para movê-la.', 'info'); return; }
      const name = await promptDialog({ title: 'Nova pilha', description: 'Dê um nome para agrupar abas relacionadas.', label: 'Nome da pilha', initial: 'Nova pilha' });
      if (name) await handleToolbarCommand('create-stack', { tabId: active.id, name });
    });
    $('#btn-split').addEventListener('click', async () => {
      const result = await handleToolbarCommand('toggle-split');
      if (result?.reason === 'not-enough-tabs') showToast('Abra outra aba para dividir a tela.', 'info');
      else if (result) showToast(result.split ? 'Visualização dividida ativada.' : 'Visualização dividida encerrada.', 'info', 2100);
    });

    $('#tab-list').addEventListener('click', (event) => {
      const close = event.target.closest('[data-close-tab]');
      if (close) {
        event.stopPropagation();
        handleToolbarCommand('close-tab', { tabId: close.dataset.closeTab });
        return;
      }
      const stackToggle = event.target.closest('[data-stack-toggle]');
      if (stackToggle) {
        handleToolbarCommand('toggle-stack', { stackId: stackToggle.dataset.stackToggle });
        return;
      }
      const tab = event.target.closest('[data-tab-id]');
      if (tab) handleToolbarCommand('activate-tab', { tabId: tab.dataset.tabId, focus: true });
    });
    $('#tab-list').addEventListener('auxclick', (event) => {
      if (event.button !== 1) return;
      const tab = event.target.closest('[data-tab-id]');
      if (tab) { event.preventDefault(); handleToolbarCommand('close-tab', { tabId: tab.dataset.tabId }); }
    });
    $('#tab-list').addEventListener('keydown', (event) => {
      const tab = event.target.closest('[data-tab-id]');
      if (!tab || event.target.closest('button')) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        handleToolbarCommand('activate-tab', { tabId: tab.dataset.tabId, focus: true });
      }
    });
    $('#tab-list').addEventListener('contextmenu', (event) => {
      const stackHeader = event.target.closest('[data-stack-toggle]');
      if (stackHeader) {
        event.preventDefault();
        showStackContextMenu(stackHeader.dataset.stackToggle, event.clientX, event.clientY);
        return;
      }
      const tab = event.target.closest('[data-tab-id]');
      if (tab) {
        event.preventDefault();
        showTabContextMenu(tab.dataset.tabId, event.clientX, event.clientY);
      }
    });

    $('#btn-back').addEventListener('click', () => handleToolbarCommand('back'));
    $('#btn-forward').addEventListener('click', () => handleToolbarCommand('forward'));
    $('#btn-reload').addEventListener('click', () => handleToolbarCommand(currentActiveTab()?.loading ? 'stop' : 'reload'));
    $('#btn-home').addEventListener('click', () => handleToolbarCommand('home'));
    $('#btn-bookmark').addEventListener('click', async () => {
      const result = await handleToolbarCommand('toggle-bookmark');
      if (result) showToast(result.added ? 'Página adicionada aos favoritos.' : 'Página removida dos favoritos.', result.added ? 'success' : 'info');
    });
    $('#btn-commands').addEventListener('click', () => openPalette());

    const omnibox = $('#omnibox');
    const omniboxForm = $('#omnibox-form');
    omnibox.addEventListener('input', () => {
      omniboxDirty = true;
      omniboxForm.classList.add('has-value');
    });
    omnibox.addEventListener('focus', () => {
      if (!omniboxDirty) requestAnimationFrame(() => omnibox.select());
    });
    omnibox.addEventListener('blur', () => {
      setTimeout(() => {
        if (omniboxDirty && document.activeElement !== omnibox) {
          omniboxDirty = false;
          omnibox.value = currentActiveTab()?.url ?? '';
          updateOmniboxVisual();
        }
      }, 0);
    });
    omnibox.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        omniboxDirty = false;
        omnibox.value = currentActiveTab()?.url ?? '';
        updateOmniboxVisual();
        omnibox.blur();
        handleToolbarCommand('focus-view');
      }
    });
    omniboxForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      const value = omnibox.value.trim();
      if (!value) return;
      omniboxDirty = false;
      omnibox.blur();
      await handleToolbarCommand('navigate', { input: value });
    });

    $('#bookmarks-bar-items').addEventListener('click', (event) => {
      const button = event.target.closest('[data-bookmark-open]');
      if (!button) return;
      const bookmark = findBookmark(button.dataset.bookmarkOpen);
      if (!bookmark) return;
      handleToolbarCommand('navigate-url', { url: bookmark.url, newTab: event.ctrlKey || event.metaKey });
    });
    $('#bookmarks-bar-items').addEventListener('auxclick', (event) => {
      if (event.button !== 1) return;
      const button = event.target.closest('[data-bookmark-open]');
      if (!button) return;
      event.preventDefault();
      const bookmark = findBookmark(button.dataset.bookmarkOpen);
      if (bookmark) handleToolbarCommand('navigate-url', { url: bookmark.url, newTab: true });
    });

    $('#modal-root').addEventListener('click', (event) => {
      const link = event.target.closest('[data-external-url]');
      if (!link) return;
      event.preventDefault();
      api.openExternal(link.dataset.externalUrl);
    });
    $('#context-menu-root').addEventListener('click', (event) => {
      const button = event.target.closest('[data-context-index]');
      if (button) runContextItem(Number(button.dataset.contextIndex));
    });
    $('#context-menu-root').addEventListener('contextmenu', (event) => event.preventDefault());

    document.addEventListener('pointerdown', (event) => {
      if (contextItems && !event.target.closest('.context-menu')) closeContextMenu();
    }, true);
    window.addEventListener('blur', () => closeContextMenu());
    window.addEventListener('resize', () => closeContextMenu());
    window.addEventListener('resize', () => {
      if (palette) closePalette();
      if (activeModal) closeActiveModal(null);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;
      if (contextItems) { event.preventDefault(); closeContextMenu(); }
      else if (palette) { event.preventDefault(); closePalette(); }
      else if (activeModal) { event.preventDefault(); const modal = activeModal; if (typeof modal.onCancel === 'function') modal.onCancel(); closeActiveModal(modalsDefaultValue(modal)); }
    });
    document.addEventListener('error', (event) => {
      const target = event.target;
      if (target instanceof HTMLImageElement && target.hasAttribute('data-favicon')) {
        const parent = target.parentElement;
        if (!parent) return;
        const fallback = parent.dataset.faviconFallback || parent.dataset.rowInitial || parent.dataset.initial || '•';
        parent.textContent = fallback;
      }
    }, true);
  }

  async function init() {
    collapsedDock = false;
    openPanelName = null;
    try {
      collapsedDock = localStorage.getItem('vnn.dockCollapsed') === '1';
      const storedPanel = localStorage.getItem('vnn.openPanel');
      if (storedPanel && PANEL_TITLES[storedPanel]) openPanelName = storedPanel;
    } catch {
      // Preferências de interface são opcionais.
    }

    bindEvents();
    updateDockButtonState();
    setupResizeReporter();

    api.onState((state) => applyState(state));
    api.onFocusOmnibox(() => focusOmnibox());
    api.onOpenCommandPalette(() => openPalette());
    api.onTogglePanel((name) => setPanel(name, { toggle: true }));
    api.onToast(({ message, tone }) => showToast(message, tone));

    try {
      const state = await api.getState();
      applyState(state);
    } catch (error) {
      showToast(`Não foi possível carregar o estado do navegador: ${cleanError(error)}`, 'error', 8000);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
