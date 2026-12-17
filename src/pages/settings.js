(() => {
  'use strict';

  const { init, esc } = window.VNNInternal;
  const $ = (selector) => document.querySelector(selector);
  const ACCENT_NAMES = {
    '#ff626c': 'Coral',
    '#ffb648': 'Âmbar',
    '#52d3a2': 'Menta',
    '#6da9ff': 'Céu',
    '#c88cff': 'Lilás',
  };

  let current = null;
  let pending = Promise.resolve();
  let savedTimer = null;
  let importSources = [];
  let selectedImportIds = new Set();
  let importBusy = false;

  function setSaveStatus(kind) {
    const status = $('#save-status');
    status.classList.toggle('is-saving', kind === 'saving');
    status.classList.toggle('is-error', kind === 'error');
    if (kind === 'saving') status.textContent = 'Salvando alterações…';
    else if (kind === 'error') status.textContent = 'Não foi possível salvar. Tente novamente.';
    else status.textContent = 'Alterações salvas automaticamente';
  }

  function render(snapshot) {
    current = snapshot;
    const settings = snapshot.settings;
    for (const button of document.querySelectorAll('[data-theme-option]')) {
      button.setAttribute('aria-pressed', String(button.dataset.themeOption === settings.theme));
    }
    for (const button of document.querySelectorAll('[data-accent-option]')) {
      button.setAttribute('aria-pressed', String(button.dataset.accentOption === settings.accent));
    }
    $('#accent-name').textContent = ACCENT_NAMES[settings.accent] ?? '';
    const nameInput = $('#display-name');
    if (document.activeElement !== nameInput) nameInput.value = settings.displayName ?? '';
    $('#search-engine').value = settings.searchEngine;
    $('#toggle-bookmarks').setAttribute('aria-checked', String(settings.showBookmarksBar));
    $('#toggle-motion').setAttribute('aria-checked', String(settings.reduceMotion));
  }

  function save(patch) {
    setSaveStatus('saving');
    pending = pending
      .then(() => window.vnnInternal.updateSettings(patch))
      .then((settings) => {
        if (current) current = { ...current, settings };
        setSaveStatus('saved');
        clearTimeout(savedTimer);
        savedTimer = setTimeout(() => setSaveStatus('saved'), 1200);
      })
      .catch(() => setSaveStatus('error'));
    return pending;
  }

  /* ───────────────────────────── Importador ───────────────────────────── */

  function setImportStatus(message, tone = '') {
    const status = $('#import-status');
    status.textContent = message;
    status.dataset.tone = tone;
  }

  function updateImportControls() {
    const bookmarks = $('#import-bookmarks').checked;
    const history = $('#import-history').checked;
    const count = selectedImportIds.size;
    const run = $('#run-import');
    run.disabled = importBusy || count === 0 || (!bookmarks && !history);
    run.textContent = importBusy
      ? 'Importando…'
      : count > 0 ? `Importar ${count} ${count === 1 ? 'perfil' : 'perfis'}` : 'Importar selecionados';
    const allSelected = importSources.length > 0 && selectedImportIds.size === importSources.length;
    $('#import-select-all').textContent = allSelected ? 'Limpar seleção' : 'Selecionar todos';
  }

  function renderImportSources() {
    const wrap = $('#import-sources-wrap');
    wrap.hidden = importSources.length === 0;
    $('#import-sources').innerHTML = importSources.map((source) => {
      const kinds = [];
      if (source.hasBookmarks) kinds.push('Favoritos');
      if (source.hasHistory) kinds.push('Histórico');
      const initial = String(source.browserName || '?').trim().charAt(0).toUpperCase() || '?';
      return `<label class="import-source" data-source-id="${esc(source.id)}">
        <input type="checkbox" data-import-source="${esc(source.id)}" ${selectedImportIds.has(source.id) ? 'checked' : ''}>
        <span class="import-source-avatar" data-browser="${esc(source.browserId)}" aria-hidden="true">${esc(initial)}</span>
        <span class="import-source-copy"><strong>${esc(source.browserName)}</strong><span>${esc(source.profileName)}</span></span>
        <span class="import-source-tags">${kinds.map((kind) => `<span>${esc(kind)}</span>`).join('')}</span>
      </label>`;
    }).join('');
    updateImportControls();
  }

  function describeCounts(result) {
    const parts = [];
    if (result.bookmarksAdded) parts.push(`${result.bookmarksAdded} ${result.bookmarksAdded === 1 ? 'favorito adicionado' : 'favoritos adicionados'}`);
    const historyTouched = (result.historyAdded || 0) + (result.historyUpdated || 0);
    if (historyTouched) parts.push(`${historyTouched} ${historyTouched === 1 ? 'registro de histórico' : 'registros de histórico'}`);
    if (!parts.length) {
      const skipped = (result.bookmarksSkipped || 0) + (result.historySkipped || 0);
      return skipped ? `Nada novo — ${skipped} ${skipped === 1 ? 'item já existente ou ignorado' : 'itens já existentes ou ignorados'}` : 'Nada importado';
    }
    return parts.join(' · ');
  }

  function renderImportResult(result) {
    if (!result || result.cancelled) {
      setImportStatus('Importação cancelada.');
      return;
    }
    const totals = result.totals || {};
    const results = Array.isArray(result.results) ? result.results : [];
    const warnings = results.flatMap((item) => Array.isArray(item.warnings) ? item.warnings : []);
    const summary = describeCounts(totals);
    let html = `<div class="import-result-summary"><strong>Importação concluída</strong><span>${esc(summary)}.</span></div>`;
    for (const item of results) {
      const itemWarnings = Array.isArray(item.warnings) ? item.warnings : [];
      html += `<div class="import-result-item">
        <div class="import-result-item-main"><strong>${esc(item.label || 'Origem')}</strong><span>${esc(describeCounts(item))}</span></div>
        ${itemWarnings.length ? `<div class="import-warning">${itemWarnings.map((warning) => `<span>${esc(warning)}</span>`).join('')}</div>` : ''}
      </div>`;
    }
    const resultsBox = $('#import-results');
    resultsBox.innerHTML = html;
    resultsBox.hidden = false;
    const noNew = !(totals.bookmarksAdded || totals.historyAdded || totals.historyUpdated);
    if (warnings.length && noNew) setImportStatus('Importação terminou com avisos. Veja os detalhes abaixo.', 'warning');
    else if (warnings.length) setImportStatus('Importação concluída parcialmente. Veja os avisos abaixo.', 'warning');
    else setImportStatus('Importação concluída. Os painéis de favoritos e histórico já estão atualizados.', 'success');
  }

  async function scanImportSources() {
    if (importBusy) return;
    importBusy = true;
    $('#scan-import').disabled = true;
    $('#import-html-button').disabled = true;
    $('#import-results').hidden = true;
    setImportStatus('Procurando perfis locais de navegadores…');
    updateImportControls();
    try {
      const result = await window.vnnInternal.scanImportSources();
      importSources = Array.isArray(result?.sources) ? result.sources : [];
      selectedImportIds = new Set();
      if (importSources.length) {
        const count = importSources.length;
        setImportStatus(`${count} ${count === 1 ? 'perfil encontrado' : 'perfis encontrados'}. Escolha quais deseja importar.`);
        renderImportSources();
      } else {
        $('#import-sources-wrap').hidden = true;
        $('#import-sources').innerHTML = '';
        setImportStatus('Nenhum perfil compatível foi encontrado. Feche o navegador de origem e tente de novo, ou exporte os favoritos para HTML e use o botão ao lado.', 'warning');
      }
    } catch (error) {
      setImportStatus(`Não foi possível procurar navegadores: ${error?.message ?? error}`, 'error');
    } finally {
      importBusy = false;
      $('#scan-import').disabled = false;
      $('#import-html-button').disabled = false;
      updateImportControls();
    }
  }

  async function runImport() {
    if (importBusy) return;
    const includeBookmarks = $('#import-bookmarks').checked;
    const includeHistory = $('#import-history').checked;
    if (!selectedImportIds.size) {
      setImportStatus('Selecione pelo menos um perfil para importar.', 'warning');
      return;
    }
    if (!includeBookmarks && !includeHistory) {
      setImportStatus('Escolha favoritos, histórico ou ambos.', 'warning');
      return;
    }
    importBusy = true;
    $('#scan-import').disabled = true;
    $('#import-html-button').disabled = true;
    setImportStatus('Importando dados locais…');
    updateImportControls();
    try {
      const result = await window.vnnInternal.runImport({
        sourceIds: [...selectedImportIds],
        includeBookmarks,
        includeHistory,
      });
      renderImportResult(result);
    } catch (error) {
      setImportStatus(`Falha na importação: ${error?.message ?? error}`, 'error');
    } finally {
      importBusy = false;
      $('#scan-import').disabled = false;
      $('#import-html-button').disabled = false;
      updateImportControls();
    }
  }

  async function importHtml() {
    if (importBusy) return;
    importBusy = true;
    $('#scan-import').disabled = true;
    $('#import-html-button').disabled = true;
    setImportStatus('Abrindo seletor de arquivo HTML…');
    updateImportControls();
    try {
      const result = await window.vnnInternal.importHtml();
      renderImportResult(result);
    } catch (error) {
      setImportStatus(`Falha ao importar o arquivo: ${error?.message ?? error}`, 'error');
    } finally {
      importBusy = false;
      $('#scan-import').disabled = false;
      $('#import-html-button').disabled = false;
      updateImportControls();
    }
  }

  function openImporter() {
    const card = $('#import-card');
    if (!card) return;
    card.scrollIntoView({ behavior: current?.settings?.reduceMotion ? 'auto' : 'smooth', block: 'center' });
    if (!importBusy && !importSources.length) scanImportSources();
  }

  document.addEventListener('DOMContentLoaded', () => {
    init(render);
    $('#settings-form').addEventListener('submit', (event) => event.preventDefault());

    for (const button of document.querySelectorAll('[data-theme-option]')) {
      button.addEventListener('click', () => save({ theme: button.dataset.themeOption }));
    }
    for (const button of document.querySelectorAll('[data-accent-option]')) {
      button.addEventListener('click', () => save({ accent: button.dataset.accentOption }));
    }
    $('#display-name').addEventListener('change', (event) => save({ displayName: event.currentTarget.value.trim() }));
    $('#search-engine').addEventListener('change', (event) => save({ searchEngine: event.currentTarget.value }));
    $('#toggle-bookmarks').addEventListener('click', () => {
      const next = !(current?.settings.showBookmarksBar ?? true);
      $('#toggle-bookmarks').setAttribute('aria-checked', String(next));
      save({ showBookmarksBar: next });
    });
    $('#toggle-motion').addEventListener('click', () => {
      const next = !(current?.settings.reduceMotion ?? false);
      $('#toggle-motion').setAttribute('aria-checked', String(next));
      save({ reduceMotion: next });
    });
    $('#back-home').addEventListener('click', (event) => {
      event.preventDefault();
      window.vnnInternal.navigate('vnn://start/');
    });

    $('#scan-import').addEventListener('click', scanImportSources);
    $('#import-html-button').addEventListener('click', importHtml);
    $('#run-import').addEventListener('click', runImport);
    $('#import-sources').addEventListener('change', (event) => {
      const checkbox = event.target.closest('[data-import-source]');
      if (!checkbox) return;
      if (checkbox.checked) selectedImportIds.add(checkbox.dataset.importSource);
      else selectedImportIds.delete(checkbox.dataset.importSource);
      updateImportControls();
    });
    $('#import-select-all').addEventListener('click', () => {
      if (selectedImportIds.size === importSources.length && importSources.length) selectedImportIds = new Set();
      else selectedImportIds = new Set(importSources.map((source) => source.id));
      renderImportSources();
    });
    $('#import-bookmarks').addEventListener('change', updateImportControls);
    $('#import-history').addEventListener('change', updateImportControls);
    if (typeof window.vnnInternal.onOpenImporter === 'function') {
      window.vnnInternal.onOpenImporter(openImporter);
    }
    updateImportControls();
  });
})();
