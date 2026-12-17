export const HOME_URL = 'vnn://start/';
export const SETTINGS_URL = 'vnn://settings/';

export const SEARCH_ENGINES = Object.freeze({
  duckduckgo: {
    label: 'DuckDuckGo',
    searchUrl: 'https://duckduckgo.com/?q={query}',
  },
  brave: {
    label: 'Brave Search',
    searchUrl: 'https://search.brave.com/search?q={query}',
  },
  google: {
    label: 'Google',
    searchUrl: 'https://www.google.com/search?q={query}',
  },
  bing: {
    label: 'Bing',
    searchUrl: 'https://www.bing.com/search?q={query}',
  },
});

export const SEARCH_ENGINE_IDS = Object.freeze(Object.keys(SEARCH_ENGINES));

const INTERNAL_HOSTS = new Set(['start', 'settings']);
const ALLOWED_PROTOCOLS = new Set(['http:', 'https:', 'vnn:']);
const BLOCKED_EXPLICIT_SCHEME = /^(?:javascript|data|file|blob|about|chrome|chrome-extension|view-source|vbscript|ftp):/i;

/**
 * Returns a canonical, loadable URL for the protocols VNN Browser supports,
 * or null when the value should not be loaded in a tab.
 */
export function normalizeNavigableUrl(input) {
  if (typeof input !== 'string') return null;
  const raw = input.trim();
  if (!raw || raw.length > 8192) return null;

  let parsed;
  try {
    parsed = new URL(raw);
  } catch {
    return null;
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) return null;

  if (parsed.protocol === 'vnn:') {
    if (parsed.username || parsed.password) return null;
    if (!INTERNAL_HOSTS.has(parsed.hostname)) return null;
    if (parsed.port) return null;
    parsed.pathname = '/';
    parsed.search = '';
    parsed.hash = '';
  }

  return parsed.href;
}

function looksLikeHostname(value) {
  if (!value || value.length > 2048 || /\s/.test(value) || value.includes('@')) return false;

  // localhost and loopback literals are common during development.
  if (/^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?(?:[/?#]|$)/i.test(value)) return true;

  // IPv4 literal, optionally with a port and path.
  if (/^(?:\d{1,3}\.){3}\d{1,3}(?::\d+)?(?:[/?#]|$)/.test(value)) return true;

  // Hostname with at least one dot, optional port and path.
  if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?::\d+)?(?:[/?#]|$)/i.test(value)) return true;

  return false;
}

function isLocalHostname(value) {
  return /^(?:localhost|127\.0\.0\.1|\[::1\]|10\.|192\.168\.|172\.(?:1[6-9]|2\d|3[01])\.)/i.test(value);
}

export function buildSearchUrl(query, searchEngine = 'duckduckgo') {
  const engine = SEARCH_ENGINES[searchEngine] ?? SEARCH_ENGINES.duckduckgo;
  return engine.searchUrl.replace('{query}', encodeURIComponent(query));
}

/**
 * Resolves what a person typed in the address bar: a navigable URL, a
 * search-engine query, or the built-in start page for empty input.
 */
export function resolveUserInput(rawInput, searchEngine = 'duckduckgo') {
  const input = String(rawInput ?? '').trim();
  if (!input) return HOME_URL;

  if (BLOCKED_EXPLICIT_SCHEME.test(input)) {
    return buildSearchUrl(input, searchEngine);
  }

  // Explicit http(s):// or vnn:// URL.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input)) {
    const normalized = normalizeNavigableUrl(input);
    return normalized ?? buildSearchUrl(input, searchEngine);
  }

  // Scheme-less hostname, including localhost:3000 and example.com/path.
  if (looksLikeHostname(input)) {
    const candidate = `${isLocalHostname(input) ? 'http' : 'https'}://${input}`;
    const normalized = normalizeNavigableUrl(candidate);
    if (normalized) return normalized;
  }

  return buildSearchUrl(input, searchEngine);
}

export function getUrlHostname(url) {
  try {
    return new URL(url).hostname.replace(/^www\./i, '');
  } catch {
    return '';
  }
}

export function searchEngineLabel(searchEngine) {
  return (SEARCH_ENGINES[searchEngine] ?? SEARCH_ENGINES.duckduckgo).label;
}

export function titleForUrl(url) {
  const normalized = normalizeNavigableUrl(url);
  if (!normalized) return 'Nova aba';

  const parsed = new URL(normalized);
  if (parsed.protocol === 'vnn:') {
    return parsed.hostname === 'settings' ? 'Configurações' : 'Nova guia';
  }

  return parsed.hostname.replace(/^www\./i, '') || 'Nova aba';
}

export function isInternalUrl(url) {
  try {
    return new URL(url).protocol === 'vnn:';
  } catch {
    return false;
  }
}

export function isWebUrl(url) {
  try {
    const protocol = new URL(url).protocol;
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

export function sanitizeFaviconUrl(value) {
  if (typeof value !== 'string' || value.length > 8192) return '';
  if (/^data:image\/(?:png|jpeg|jpg|webp|gif|x-icon|svg\+xml);/i.test(value)) return value;
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : '';
  } catch {
    return '';
  }
}
