import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { isWebUrl, normalizeNavigableUrl, titleForUrl } from './navigation.js';

export const IMPORT_HISTORY_LIMIT = 5000;
export const IMPORT_BOOKMARK_LIMIT = 5000;

const CHROMIUM_EPOCH_OFFSET_US = 11644473600000000n;

const CHROMIUM_BROWSERS = [
  {
    id: 'chrome',
    name: 'Google Chrome',
    win: ['LOCALAPPDATA', 'Google', 'Chrome', 'User Data'],
    mac: ['Application Support', 'Google', 'Chrome'],
    linux: ['google-chrome'],
  },
  {
    id: 'edge',
    name: 'Microsoft Edge',
    win: ['LOCALAPPDATA', 'Microsoft', 'Edge', 'User Data'],
    mac: ['Application Support', 'Microsoft Edge'],
    linux: ['microsoft-edge'],
  },
  {
    id: 'brave',
    name: 'Brave',
    win: ['LOCALAPPDATA', 'BraveSoftware', 'Brave-Browser', 'User Data'],
    mac: ['Application Support', 'BraveSoftware', 'Brave-Browser'],
    linux: ['BraveSoftware', 'Brave-Browser'],
  },
  {
    id: 'vivaldi',
    name: 'Vivaldi',
    win: ['LOCALAPPDATA', 'Vivaldi', 'User Data'],
    mac: ['Application Support', 'Vivaldi'],
    linux: ['vivaldi'],
  },
  {
    id: 'chromium',
    name: 'Chromium',
    win: ['LOCALAPPDATA', 'Chromium', 'User Data'],
    mac: ['Application Support', 'Chromium'],
    linux: ['chromium'],
  },
  {
    id: 'opera',
    name: 'Opera',
    win: ['LOCALAPPDATA', 'Opera Software', 'Opera Stable'],
    mac: ['Application Support', 'com.operasoftware.Opera'],
    linux: ['opera'],
    directProfile: true,
  },
];

function cleanTitle(value) {
  if (typeof value !== 'string') return '';
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

function validDateToIso(value) {
  if (typeof value !== 'string' || !value) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

function normalizeBookmark(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const url = normalizeNavigableUrl(raw.url);
  if (!url || !isWebUrl(url)) return null;
  return {
    url,
    title: cleanTitle(raw.title) || titleForUrl(url),
    addedAt: validDateToIso(raw.addedAt),
  };
}

function normalizeHistory(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const url = normalizeNavigableUrl(raw.url);
  if (!url || !isWebUrl(url)) return null;
  return {
    url,
    title: cleanTitle(raw.title) || titleForUrl(url),
    visitedAt: validDateToIso(raw.visitedAt) ?? new Date().toISOString(),
  };
}

function uniqueBookmarks(items) {
  const byUrl = new Map();
  for (const item of items) {
    if (!item || byUrl.has(item.url)) continue;
    byUrl.set(item.url, item);
  }
  return [...byUrl.values()];
}

function uniqueHistory(items) {
  const byUrl = new Map();
  for (const item of items) {
    if (!item) continue;
    const previous = byUrl.get(item.url);
    if (!previous || Date.parse(item.visitedAt) > Date.parse(previous.visitedAt)) byUrl.set(item.url, item);
  }
  return [...byUrl.values()].sort((a, b) => Date.parse(b.visitedAt) - Date.parse(a.visitedAt));
}

function chromiumTimeToIso(value) {
  if (value === null || value === undefined || value === '') return null;
  try {
    const micros = typeof value === 'bigint'
      ? value
      : BigInt(typeof value === 'string' ? value.trim() : Math.trunc(Number(value)));
    if (micros <= CHROMIUM_EPOCH_OFFSET_US) return null;
    const milliseconds = Number((micros - CHROMIUM_EPOCH_OFFSET_US) / 1000n);
    const date = new Date(milliseconds);
    return Number.isFinite(date.getTime()) ? date.toISOString() : null;
  } catch {
    return null;
  }
}

function unixMicrosToIso(value) {
  if (value === null || value === undefined || value === '') return null;
  try {
    const micros = typeof value === 'bigint'
      ? value
      : BigInt(typeof value === 'string' ? value.trim() : Math.trunc(Number(value)));
    if (micros <= 0n) return null;
    const date = new Date(Number(micros / 1000n));
    return Number.isFinite(date.getTime()) ? date.toISOString() : null;
  } catch {
    return null;
  }
}

function unixSecondsToIso(value) {
  if (value === null || value === undefined || value === '') return null;
  const seconds = Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  // Aceita também carimbos em milissegundos encontrados em exports antigos.
  const milliseconds = seconds > 100000000000 ? seconds : seconds * 1000;
  const date = new Date(milliseconds);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

export function parseChromiumBookmarks(input) {
  let data;
  try {
    data = typeof input === 'string' ? JSON.parse(input) : input;
  } catch {
    throw new Error('Arquivo de favoritos do Chromium inválido (JSON não reconhecido).');
  }
  if (!data || typeof data !== 'object' || !data.roots || typeof data.roots !== 'object') {
    throw new Error('Arquivo de favoritos do Chromium sem a estrutura de pastas esperada.');
  }

  const collected = [];
  const stack = Object.values(data.roots).reverse();
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node !== 'object') continue;
    if (node.type === 'url' && typeof node.url === 'string') {
      const item = normalizeBookmark({ title: node.name, url: node.url, addedAt: chromiumTimeToIso(node.date_added) });
      if (item) collected.push(item);
    }
    if (Array.isArray(node.children)) {
      for (let index = node.children.length - 1; index >= 0; index -= 1) stack.push(node.children[index]);
    }
  }
  return uniqueBookmarks(collected).slice(0, IMPORT_BOOKMARK_LIMIT);
}

function decodeHtmlEntities(value) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
  return String(value ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (match, code) => {
    if (code[0] === '#') {
      const numeric = code[1].toLowerCase() === 'x' ? Number.parseInt(code.slice(2), 16) : Number.parseInt(code.slice(1), 10);
      if (Number.isInteger(numeric) && numeric > 0 && numeric <= 0x10ffff) {
        try { return String.fromCodePoint(numeric); } catch { return ''; }
      }
      return match;
    }
    return named[code.toLowerCase()] ?? match;
  });
}

function parseHtmlAttributes(source) {
  const attributes = {};
  const pattern = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/g;
  let match;
  while ((match = pattern.exec(source))) {
    attributes[match[1].toLowerCase()] = decodeHtmlEntities(match[2] ?? match[3] ?? match[4] ?? '');
  }
  return attributes;
}

/**
 * Lê o formato Netscape Bookmark File exportado por navegadores e ferramentas
 * de favoritos. A estrutura de pastas é achatada de forma intencional nesta
 * versão; cada bookmark válido é preservado com seu título e data.
 */
export function parseBookmarkHtml(html) {
  if (typeof html !== 'string') throw new Error('Arquivo HTML de favoritos inválido.');
  if (html.length > 25_000_000) throw new Error('Arquivo HTML de favoritos muito grande (limite de 25 MB).');
  const collected = [];
  const anchorPattern = /<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi;
  let match;
  while ((match = anchorPattern.exec(html))) {
    const attributes = parseHtmlAttributes(match[1]);
    if (!attributes.href) continue;
    const title = decodeHtmlEntities(match[2].replace(/<[^>]*>/g, ' '));
    const item = normalizeBookmark({
      title,
      url: attributes.href,
      addedAt: unixSecondsToIso(attributes.add_date),
    });
    if (item) collected.push(item);
  }
  return uniqueBookmarks(collected).slice(0, IMPORT_BOOKMARK_LIMIT);
}

function safeReaddir(fsImpl, directory) {
  try {
    return fsImpl.readdirSync(directory, { withFileTypes: true });
  } catch {
    return [];
  }
}

function safeExists(fsImpl, filePath) {
  try {
    return Boolean(filePath) && fsImpl.existsSync(filePath);
  } catch {
    return false;
  }
}

function readJsonSafe(fsImpl, filePath) {
  try {
    return JSON.parse(fsImpl.readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function sourceId(engine, profilePath) {
  return `${engine}-${createHash('sha256').update(`${engine}:${profilePath}`).digest('hex').slice(0, 16)}`;
}

function resolveChromiumRoot(spec, platform, env, homeDir) {
  if (platform === 'win32') {
    const localAppData = env.LOCALAPPDATA || path.join(homeDir, 'AppData', 'Local');
    return path.join(localAppData, ...spec.win.slice(1));
  }
  if (platform === 'darwin') return path.join(homeDir, 'Library', ...spec.mac);
  const configRoot = env.XDG_CONFIG_HOME || path.join(homeDir, '.config');
  return path.join(configRoot, ...spec.linux);
}

function makeChromiumSources(spec, platform, env, homeDir, fsImpl) {
  const root = resolveChromiumRoot(spec, platform, env, homeDir);
  const infoCache = readJsonSafe(fsImpl, path.join(root, 'Local State'))?.profile?.info_cache;
  const candidateDirs = [];

  if (spec.directProfile) {
    candidateDirs.push({ dir: root, name: 'Padrão' });
  } else {
    const rootHasData = safeExists(fsImpl, path.join(root, 'Bookmarks')) || safeExists(fsImpl, path.join(root, 'History'));
    if (rootHasData) candidateDirs.push({ dir: root, name: infoCache?.['']?.name || 'Padrão' });
    for (const entry of safeReaddir(fsImpl, root ?? '.')) {
      if (!entry.isDirectory()) continue;
      if (spec.directProfile && !['Default', 'Profile 1'].includes(entry.name)) continue;
      const dir = path.join(root, entry.name);
      const hasData = safeExists(fsImpl, path.join(dir, 'Bookmarks')) || safeExists(fsImpl, path.join(dir, 'History'));
      if (!hasData) continue;
      const cachedName = infoCache?.[entry.name]?.name;
      candidateDirs.push({ dir, name: cachedName || (entry.name === 'Default' ? 'Padrão' : entry.name) });
    }
  }

  const sources = [];
  const seen = new Set();
  for (const candidate of candidateDirs) {
    if (seen.has(candidate.dir)) continue;
    seen.add(candidate.dir);
    const bookmarksPath = path.join(candidate.dir, 'Bookmarks');
    const historyPath = path.join(candidate.dir, 'History');
    const hasBookmarks = safeExists(fsImpl, bookmarksPath);
    const hasHistory = safeExists(fsImpl, historyPath);
    if (!hasBookmarks && !hasHistory) continue;
    sources.push({
      id: sourceId('chromium', candidate.dir),
      engine: 'chromium',
      browserId: spec.id,
      browserName: spec.name,
      profileName: candidate.name,
      profilePath: candidate.dir,
      bookmarksPath: hasBookmarks ? bookmarksPath : null,
      historyPath: hasHistory ? historyPath : null,
      hasBookmarks,
      hasHistory,
    });
  }
  return sources;
}

function firefoxProfileNames(fsImpl, root) {
  const names = new Map();
  const iniPath = path.join(root, 'profiles.ini');
  if (!safeExists(fsImpl, iniPath)) return names;
  let text = '';
  try { text = fsImpl.readFileSync(iniPath, 'utf8'); } catch { return names; }
  let section = null;
  let current = {};
  const flush = () => {
    if (!section?.startsWith('Profile') || !current.Path) return;
    const normalized = current.Path.replaceAll('\\', '/');
    names.set(path.basename(normalized), current.Name || path.basename(normalized));
  };
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith('[') && line.endsWith(']')) {
      flush();
      section = line.slice(1, -1);
      current = {};
    } else if (line.includes('=')) {
      const index = line.indexOf('=');
      current[line.slice(0, index).trim()] = line.slice(index + 1).trim();
    }
  }
  flush();
  return names;
}

function makeFirefoxSources(platform, env, homeDir, fsImpl) {
  let root;
  if (platform === 'win32') {
    const roaming = env.APPDATA || path.join(homeDir, 'AppData', 'Roaming');
    root = path.join(roaming, 'Mozilla', 'Firefox');
  } else if (platform === 'darwin') {
    root = path.join(homeDir, 'Library', 'Application Support', 'Firefox');
  } else {
    root = path.join(homeDir, '.mozilla', 'firefox');
  }
  if (!safeExists(fsImpl, root)) return [];

  const profileNames = firefoxProfileNames(fsImpl, root);
  const directories = new Set();
  for (const entry of safeReaddir(fsImpl, root)) {
    if (!entry.isDirectory()) continue;
    const direct = path.join(root, entry.name);
    if (safeExists(fsImpl, path.join(direct, 'places.sqlite'))) directories.add(direct);
    for (const child of safeReaddir(fsImpl, direct)) {
      if (!child.isDirectory()) continue;
      const nested = path.join(direct, child.name);
      if (safeExists(fsImpl, path.join(nested, 'places.sqlite'))) directories.add(nested);
    }
  }

  return [...directories].sort().map((directory) => {
    const base = path.basename(directory);
    return {
      id: sourceId('firefox', directory),
      engine: 'firefox',
      browserId: 'firefox',
      browserName: 'Mozilla Firefox',
      profileName: profileNames.get(base) || (base.includes('.') ? base.split('.').slice(1).join('.') || base : base),
      profilePath: directory,
      bookmarksPath: path.join(directory, 'places.sqlite'),
      historyPath: path.join(directory, 'places.sqlite'),
      hasBookmarks: true,
      hasHistory: true,
    };
  });
}

/**
 * Encontra perfis locais de navegadores compatíveis sem abrir nem modificar
 * seus bancos. A leitura só acontece quando o usuário escolhe importar.
 */
export function discoverImportSources({
  platform = process.env.VNN_IMPORT_PLATFORM || process.platform,
  env = process.env,
  homeDir = null,
  fsImpl = fs,
} = {}) {
  // Resolve o diretório base: VNN_IMPORT_HOME primeiro, depois o home do usuário.
  // Isso permite testar com perfis sintéticos sem escrever no home real.
  const resolvedHomeDir = homeDir ?? process.env.VNN_IMPORT_HOME ?? os.homedir();
  const sources = [];
  for (const spec of CHROMIUM_BROWSERS) {
    sources.push(...makeChromiumSources(spec, platform, env, resolvedHomeDir, fsImpl));
  }
  sources.push(...makeFirefoxSources(platform, env, resolvedHomeDir, fsImpl));
  return sources;
}

export function publicImportSource(source) {
  return {
    id: source.id,
    engine: source.engine,
    browserId: source.browserId,
    browserName: source.browserName,
    profileName: source.profileName,
    hasBookmarks: Boolean(source.hasBookmarks),
    hasHistory: Boolean(source.hasHistory),
  };
}

async function withSqliteCopy(databasePath, callback) {
  let sqlite;
  try {
    sqlite = await import('node:sqlite');
  } catch {
    throw new Error('Leitura de bancos SQLite indisponível neste runtime. Use a importação por arquivo HTML para favoritos.');
  }
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'vnn-import-'));
  const basename = path.basename(databasePath);
  try {
    // Bancos de navegadores costumam estar em WAL e podem estar em uso. Lemos
    // uma cópia temporária para nunca bloquear nem alterar o perfil original.
    for (const suffix of ['', '-wal', '-shm']) {
      const origin = databasePath + suffix;
      if (safeExists(fs, origin)) fs.copyFileSync(origin, path.join(tempDir, basename + suffix));
    }
    const database = new sqlite.DatabaseSync(path.join(tempDir, basename));
    try {
      return callback(database);
    } finally {
      database.close();
    }
  } finally {
    try { fs.rmSync(tempDir, { recursive: true, force: true }); } catch { /* melhor esforço */ }
  }
}

function rowsForChromiumHistory(database, limit) {
  const known = database.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'urls'").get();
  if (!known) throw new Error('Banco de histórico do Chromium sem a tabela esperada.');
  const statement = database.prepare(`
    SELECT url, title, last_visit_time AS visited_time
    FROM urls
    WHERE url LIKE 'http://%' OR url LIKE 'https://%'
    ORDER BY last_visit_time DESC
    LIMIT ?
  `);
  // Timestamps do Chromium excedem Number.MAX_SAFE_INTEGER; pedimos BigInt
  // para não perder precisão nem receber erro de leitura no node:sqlite.
  if (typeof statement.setReadBigInts === 'function') statement.setReadBigInts(true);
  return statement.all(limit);
}

function rowsForFirefoxBookmarks(database, limit) {
  const statement = database.prepare(`
    SELECT h.url AS url, COALESCE(NULLIF(b.title, ''), h.title) AS title, b.dateAdded AS added_at
    FROM moz_bookmarks b
    JOIN moz_places h ON h.id = b.fk
    WHERE b.type = 1 AND (h.url LIKE 'http://%' OR h.url LIKE 'https://%')
    ORDER BY b.dateAdded DESC
    LIMIT ?
  `);
  if (typeof statement.setReadBigInts === 'function') statement.setReadBigInts(true);
  return statement.all(limit);
}

function rowsForFirefoxHistory(database, limit) {
  const statement = database.prepare(`
    SELECT h.url AS url, h.title AS title, v.visit_date AS visited_at
    FROM moz_historyvisits v
    JOIN moz_places h ON h.id = v.place_id
    WHERE h.url LIKE 'http://%' OR h.url LIKE 'https://%'
    ORDER BY v.visit_date DESC
    LIMIT ?
  `);
  if (typeof statement.setReadBigInts === 'function') statement.setReadBigInts(true);
  return statement.all(limit);
}

function friendlyImportError(error) {
  if (error?.code === 'ENOENT') return 'arquivo não encontrado';
  if (error instanceof SyntaxError) return 'arquivo inválido';
  return String(error?.message ?? error ?? 'erro desconhecido');
}

/**
 * Lê favoritos e/ou histórico de uma fonte previamente descoberta.
 * Retorna listas já normalizadas e avisos não fatais por tipo de dado.
 */
export async function readImportSource(source, { includeBookmarks = true, includeHistory = true } = {}) {
  const data = { bookmarks: [], history: [], warnings: [] };
  if (!source || typeof source !== 'object') return data;

  if (includeBookmarks && source.hasBookmarks && source.bookmarksPath) {
    try {
      if (source.engine === 'firefox') {
        const rows = await withSqliteCopy(source.bookmarksPath, (db) => rowsForFirefoxBookmarks(db, IMPORT_BOOKMARK_LIMIT));
        data.bookmarks = uniqueBookmarks(rows.map((row) => normalizeBookmark({
          title: row.title,
          url: row.url,
          addedAt: unixMicrosToIso(row.added_at),
        }))).slice(0, IMPORT_BOOKMARK_LIMIT);
      } else {
        data.bookmarks = parseChromiumBookmarks(fs.readFileSync(source.bookmarksPath, 'utf8'));
      }
    } catch (error) {
      data.warnings.push(`Favoritos: ${friendlyImportError(error)}`);
    }
  }

  if (includeHistory && source.hasHistory && source.historyPath) {
    try {
      if (source.engine === 'firefox') {
        const rows = await withSqliteCopy(source.historyPath, (db) => rowsForFirefoxHistory(db, IMPORT_HISTORY_LIMIT));
        data.history = uniqueHistory(rows.map((row) => normalizeHistory({
          title: row.title,
          url: row.url,
          visitedAt: unixMicrosToIso(row.visited_at),
        }))).slice(0, IMPORT_HISTORY_LIMIT);
      } else {
        const rows = await withSqliteCopy(source.historyPath, (db) => rowsForChromiumHistory(db, IMPORT_HISTORY_LIMIT));
        data.history = uniqueHistory(rows.map((row) => normalizeHistory({
          title: row.title,
          url: row.url,
          visitedAt: chromiumTimeToIso(row.visited_time),
        }))).slice(0, IMPORT_HISTORY_LIMIT);
      }
    } catch (error) {
      data.warnings.push(`Histórico: ${friendlyImportError(error)}`);
    }
  }

  return data;
}
