(() => {
  'use strict';

  const { init } = window.VNNInternal;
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
  });
})();
