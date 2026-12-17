(() => {
  'use strict';

  function esc(value) {
    return String(value ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function accentInk(hex) {
    const clean = String(hex).replace('#', '');
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return (0.299 * r + 0.587 * g + 0.114 * b) > 145 ? '#1d1118' : '#ffffff';
  }

  function getHost(url) {
    try {
      return new URL(url).hostname.replace(/^www\./i, '');
    } catch {
      return '';
    }
  }

  function formatRelative(iso) {
    const timestamp = Date.parse(iso);
    if (!Number.isFinite(timestamp)) return '';
    const minutes = Math.floor(Math.max(0, Date.now() - timestamp) / 60000);
    if (minutes < 1) return 'agora';
    if (minutes < 60) return `há ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `há ${hours} h`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `há ${days} d`;
    return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short' }).format(new Date(timestamp));
  }

  function applyAppearance(snapshot) {
    const root = document.documentElement;
    root.dataset.theme = snapshot.resolvedTheme;
    root.dataset.reduceMotion = snapshot.settings.reduceMotion ? 'true' : 'false';
    root.style.setProperty('--accent', snapshot.settings.accent);
    root.style.setProperty('--accent-ink', accentInk(snapshot.settings.accent));
  }

  /**
   * Loads state, applies the visual theme and subscribes to future changes.
   * Pages call this once with a callback that owns their DOM rendering.
   */
  async function init(onState) {
    const bridge = window.vnnInternal;
    if (!bridge) {
      document.body.insertAdjacentHTML('beforeend', '<p class="bridge-warning">Esta página precisa ser aberta dentro do VNN Browser.</p>');
      return null;
    }
    let snapshot = await bridge.getState();
    applyAppearance(snapshot);
    if (typeof onState === 'function') onState(snapshot);
    bridge.onState((next) => {
      snapshot = next;
      applyAppearance(next);
      if (typeof onState === 'function') onState(next);
    });
    return snapshot;
  }

  window.VNNInternal = { esc, accentInk, getHost, formatRelative, init };
})();
