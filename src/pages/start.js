(() => {
  'use strict';

  const { esc, getHost, formatRelative, init } = window.VNNInternal;
  const $ = (selector) => document.querySelector(selector);

  const DEFAULT_SITES = [
    { name: 'Wikipédia', url: 'https://pt.wikipedia.org/', tile: '#8aa4ff' },
    { name: 'GitHub', url: 'https://github.com/', tile: '#c0b7d7' },
    { name: 'MDN Web Docs', url: 'https://developer.mozilla.org/pt-BR/', tile: '#6da9ff' },
    { name: 'DuckDuckGo', url: 'https://duckduckgo.com/', tile: '#ff9b6a' },
    { name: 'YouTube', url: 'https://www.youtube.com/', tile: '#ff6b7a' },
    { name: 'Reddit', url: 'https://www.reddit.com/', tile: '#ffae5c' },
  ];
  const TILE_COLORS = ['#ff6b86', '#ffb648', '#52d3a2', '#6da9ff', '#c88cff', '#ff9568'];

  function isWebUrl(url) {
    try {
      const protocol = new URL(url).protocol;
      return protocol === 'http:' || protocol === 'https:';
    } catch {
      return false;
    }
  }

  function greeting() {
    const hour = new Date().getHours();
    if (hour < 5) return 'Boa madrugada';
    if (hour < 12) return 'Bom dia';
    if (hour < 18) return 'Boa tarde';
    return 'Boa noite';
  }

  function updateClock() {
    const now = new Date();
    const dateText = new Intl.DateTimeFormat('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' }).format(now);
    $('#today-label').textContent = dateText.charAt(0).toUpperCase() + dateText.slice(1);
  }

  function buildShortcuts(snapshot) {
    const counts = new Map();
    for (const entry of snapshot.history ?? []) {
      if (!isWebUrl(entry.url)) continue;
      let key;
      try { key = new URL(entry.url).origin; } catch { continue; }
      const current = counts.get(key) ?? { count: 0, name: entry.title, url: key, host: getHost(entry.url) };
      current.count += 1;
      counts.set(key, current);
    }
    const visited = [...counts.values()].sort((a, b) => b.count - a.count).slice(0, 4).map((item, index) => ({
      name: item.name,
      url: item.url,
      tile: TILE_COLORS[index % TILE_COLORS.length],
    }));
    const usedHosts = new Set(visited.map((site) => getHost(site.url)));
    const defaults = DEFAULT_SITES.filter((site) => !usedHosts.has(getHost(site.url)));
    return [...visited, ...defaults].slice(0, 6);
  }

  function shortcutMarkup(site) {
    return `<a class="shortcut-card" href="${esc(site.url)}" data-site-url="${esc(site.url)}">
      <span class="shortcut-tile" style="--tile:${esc(site.tile)}">${esc(Array.from(site.name)[0].toUpperCase())}</span>
      <span class="shortcut-copy"><span class="shortcut-name">${esc(site.name)}</span><span class="shortcut-host">${esc(getHost(site.url))}</span></span>
      <svg class="icon icon-sm shortcut-arrow" aria-hidden="true"><use href="#s-up-right"></use></svg>
    </a>`;
  }

  function renderRecent(snapshot) {
    const container = $('#recent-list');
    const recent = (snapshot.history ?? []).filter((entry) => isWebUrl(entry.url)).slice(0, 4);
    if (!recent.length) {
      container.innerHTML = '<p class="recent-empty">Suas páginas recentes vão aparecer aqui. O histórico fica somente neste computador.</p>';
      return;
    }
    container.innerHTML = recent.map((entry) => `<button type="button" class="recent-item" data-recent-url="${esc(entry.url)}">
      <span class="recent-dot"></span><span class="recent-title">${esc(entry.title)}</span><span class="recent-time">${esc(formatRelative(entry.visitedAt))}</span>
    </button>`).join('');
  }

  function render(snapshot) {
    const baseGreeting = greeting();
    const displayName = snapshot.settings.displayName?.trim();
    const greetingLine = displayName ? `${baseGreeting}, ${displayName}` : baseGreeting;
    $('#greeting-line').textContent = greetingLine.toUpperCase();
    const engineLabel = snapshot.searchEngineLabels?.[snapshot.settings.searchEngine] ?? 'DuckDuckGo';
    $('#engine-name').textContent = engineLabel;
    $('#search-input').placeholder = `Pesquise com ${engineLabel} ou digite um endereço`;
    $('#shortcut-grid').innerHTML = buildShortcuts(snapshot).map(shortcutMarkup).join('');
    renderRecent(snapshot);
    updateClock();
  }

  document.addEventListener('DOMContentLoaded', () => {
    init(render);

    $('#search-form').addEventListener('submit', (event) => {
      event.preventDefault();
      const value = $('#search-input').value.trim();
      if (value) window.vnnInternal.navigate(value);
    });
    $('#shortcut-grid').addEventListener('click', (event) => {
      const card = event.target.closest('[data-site-url]');
      if (!card) return;
      event.preventDefault();
      window.vnnInternal.navigate(card.dataset.siteUrl);
    });
    $('#recent-list').addEventListener('click', (event) => {
      const item = event.target.closest('[data-recent-url]');
      if (item) window.vnnInternal.navigate(item.dataset.recentUrl);
    });
    document.addEventListener('keydown', (event) => {
      if (event.key === '/' && document.activeElement !== $('#search-input')) {
        event.preventDefault();
        $('#search-input').focus();
      }
    });
    setInterval(updateClock, 60000);
  });
})();
