import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  discoverImportSources,
  parseBookmarkHtml,
  parseChromiumBookmarks,
  publicImportSource,
  readImportSource,
} from '../src/main/importer.js';

const CHROME_OFFSET = 11644473600000000n;
let tempRoot;

test.beforeEach(() => {
  tempRoot = fs.mkdtempSync(path.join(process.cwd(), 'tests', '.tmp-import-'));
});
test.afterEach(() => {
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

function writeFile(filePath, content = '') {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
}

function chromeMicros(iso) {
  return CHROME_OFFSET + BigInt(Date.parse(iso)) * 1000n;
}

function firefoxMicros(iso) {
  return BigInt(Date.parse(iso)) * 1000n;
}

function createChromiumHistory(filePath, rows) {
  writeFile(filePath, '');
  const db = new DatabaseSync(filePath);
  db.exec('CREATE TABLE urls (id INTEGER PRIMARY KEY, url TEXT, title TEXT, last_visit_time INTEGER)');
  const insert = db.prepare('INSERT INTO urls (url, title, last_visit_time) VALUES (?, ?, ?)');
  rows.forEach((row, index) => insert.run(row.url, row.title ?? '', row.visited ?? chromeMicros('2025-05-01T12:00:00.000Z') + BigInt(index)));
  db.close();
}

function createFirefoxPlaces(filePath, { bookmarks = [], history = [] } = {}) {
  writeFile(filePath, '');
  const db = new DatabaseSync(filePath);
  db.exec(`
    CREATE TABLE moz_places (id INTEGER PRIMARY KEY, url TEXT, title TEXT);
    CREATE TABLE moz_bookmarks (id INTEGER PRIMARY KEY, type INTEGER, fk INTEGER, title TEXT, dateAdded INTEGER);
    CREATE TABLE moz_historyvisits (id INTEGER PRIMARY KEY, place_id INTEGER, visit_date INTEGER);
  `);
  const insertPlace = db.prepare('INSERT INTO moz_places (id, url, title) VALUES (?, ?, ?)');
  const insertBookmark = db.prepare('INSERT INTO moz_bookmarks (id, type, fk, title, dateAdded) VALUES (?, ?, ?, ?, ?)');
  const insertVisit = db.prepare('INSERT INTO moz_historyvisits (id, place_id, visit_date) VALUES (?, ?, ?)');
  let placeId = 1;
  for (const item of bookmarks) {
    insertPlace.run(placeId, item.url, item.title ?? '');
    insertBookmark.run(placeId, 1, placeId, item.title ?? null, firefoxMicros(item.addedAt ?? '2025-02-01T00:00:00.000Z'));
    placeId += 1;
  }
  for (const item of history) {
    insertPlace.run(placeId, item.url, item.title ?? '');
    insertVisit.run(placeId, placeId, firefoxMicros(item.visitedAt ?? '2025-03-01T00:00:00.000Z'));
    placeId += 1;
  }
  insertBookmark.run(9999, 2, null, 'Pasta', firefoxMicros('2024-01-01T00:00:00.000Z'));
  db.close();
}

test('lê favoritos JSON do Chromium, normaliza URLs e ignora esquemas perigosos', () => {
  const data = {
    roots: {
      bookmark_bar: {
        type: 'folder',
        children: [
          { type: 'url', name: 'Exemplo', url: 'https://example.com/path', date_added: String(chromeMicros('2025-01-02T00:00:00.000Z')) },
          { type: 'url', name: 'Script', url: 'javascript:alert(1)' },
          { type: 'url', name: 'Duplicado', url: 'https://example.com/path' },
          { type: 'url', name: 'Interna', url: 'vnn://settings/' },
        ],
      },
      other: {
        type: 'folder',
        children: [{ type: 'folder', name: 'Sub', children: [{ type: 'url', name: 'Outro', url: 'https://example.org' }] }],
      },
      sync_transaction_version: '1',
    },
  };
  const result = parseChromiumBookmarks(JSON.stringify(data));
  assert.equal(result.length, 2);
  assert.deepEqual(result.map((item) => item.url), ['https://example.com/path', 'https://example.org/']);
  assert.equal(result[0].title, 'Exemplo');
  assert.equal(result[0].addedAt, '2025-01-02T00:00:00.000Z');
});

test('rejeita JSON de favoritos inválido ou sem roots', () => {
  assert.throws(() => parseChromiumBookmarks('{ não é json'), /inválido/i);
  assert.throws(() => parseChromiumBookmarks({ foo: [] }), /estrutura/i);
});

test('lê HTML Netscape de favoritos com entidades, datas e deduplicação', () => {
  const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
    <DL><p>
      <DT><A HREF="https://example.com/a?x=1&amp;y=2" ADD_DATE="1700000000">Título &amp; <b>negrito</b></A>
      <DT><A HREF='https://example.org/' ADD_DATE="1700000001">Outro &#39;site&#39;</A>
      <DT><A HREF="javascript:alert(1)">Ruim</A>
      <DT><A HREF="https://example.com/a?x=1&y=2" ADD_DATE="1700000002">Duplicado</A>
    </DL>`;
  const result = parseBookmarkHtml(html);
  assert.equal(result.length, 2);
  assert.equal(result[0].url, 'https://example.com/a?x=1&y=2');
  assert.equal(result[0].title, 'Título & negrito');
  assert.equal(result[0].addedAt, '2023-11-14T22:13:20.000Z');
  assert.equal(result[1].url, 'https://example.org/');
  assert.equal(result[1].title, "Outro 'site'");
});

test('descobre perfis Chromium e Firefox sem abrir seus bancos', () => {
  const home = path.join(tempRoot, 'home');
  writeFile(path.join(home, '.config', 'vivaldi', 'Default', 'Bookmarks'), '{"roots":{}}');
  writeFile(path.join(home, '.config', 'vivaldi', 'Default', 'History'), '');
  writeFile(path.join(home, '.config', 'vivaldi', 'Local State'), JSON.stringify({ profile: { info_cache: { Default: { name: 'Pessoal' } } } }));
  writeFile(path.join(home, '.config', 'google-chrome', 'Default', 'Bookmarks'), '{"roots":{}}');
  writeFile(path.join(home, '.mozilla', 'firefox', 'Profiles', 'abcd.default-release', 'places.sqlite'), '');
  const sources = discoverImportSources({ platform: 'linux', env: {}, homeDir: home, fsImpl: fs });
  const byBrowser = Object.fromEntries(sources.map((source) => [source.browserId, source]));
  assert.deepEqual(Object.keys(byBrowser), ['chrome', 'vivaldi', 'firefox']);
  assert.equal(byBrowser.vivaldi.profileName, 'Pessoal');
  assert.equal(byBrowser.vivaldi.hasBookmarks, true);
  assert.equal(byBrowser.vivaldi.hasHistory, true);
  assert.equal(byBrowser.chrome.hasHistory, false);
  assert.equal(byBrowser.firefox.profileName, 'default-release');
  assert.equal(byBrowser.firefox.engine, 'firefox');
  const exposed = publicImportSource(byBrowser.vivaldi);
  assert.equal(exposed.profilePath, undefined);
  assert.equal(exposed.hasBookmarks, true);
});

test('descobre perfis em caminhos do Windows injetados', () => {
  const localAppData = path.join(tempRoot, 'LocalAppData');
  writeFile(path.join(localAppData, 'Vivaldi', 'User Data', 'Default', 'Bookmarks'), '{"roots":{}}');
  writeFile(path.join(localAppData, 'BraveSoftware', 'Brave-Browser', 'User Data', 'Profile 1', 'History'), '');
  const sources = discoverImportSources({ platform: 'win32', env: { LOCALAPPDATA: localAppData }, homeDir: path.join(tempRoot, 'home'), fsImpl: fs });
  assert.deepEqual(sources.map((source) => source.browserId), ['brave', 'vivaldi']);
  assert.equal(sources.find((source) => source.browserId === 'brave').profileName, 'Profile 1');
  assert.equal(sources.find((source) => source.browserId === 'vivaldi').profileName, 'Padrão');
});

test('lê Bookmarks JSON e History SQLite de um perfil Chromium', async () => {
  const profile = path.join(tempRoot, 'chromium-profile');
  const bookmarksPath = path.join(profile, 'Bookmarks');
  writeFile(bookmarksPath, JSON.stringify({ roots: { bookmark_bar: { children: [
    { type: 'url', name: 'Docs', url: 'https://docs.example/' },
    { type: 'url', name: 'Ignorar', url: 'chrome://settings/' },
  ] } } }));
  const historyPath = path.join(profile, 'History');
  createChromiumHistory(historyPath, [
    { url: 'https://docs.example/', title: 'Docs', visited: chromeMicros('2025-05-01T12:00:00.000Z') },
    { url: 'https://news.example/', title: 'Notícias', visited: chromeMicros('2025-05-02T12:00:00.000Z') },
    { url: 'https://docs.example/', title: 'Docs atualizado', visited: chromeMicros('2025-05-03T12:00:00.000Z') },
    { url: 'chrome://history/', title: 'Interna', visited: chromeMicros('2025-05-04T12:00:00.000Z') },
  ]);
  const source = {
    id: 'chromium-test', engine: 'chromium', browserId: 'chrome', browserName: 'Google Chrome', profileName: 'Teste',
    profilePath: profile, bookmarksPath, historyPath, hasBookmarks: true, hasHistory: true,
  };
  const data = await readImportSource(source, { includeBookmarks: true, includeHistory: true });
  assert.deepEqual(data.warnings, []);
  assert.deepEqual(data.bookmarks.map((item) => item.url), ['https://docs.example/']);
  assert.equal(data.history.length, 2);
  assert.equal(data.history[0].url, 'https://docs.example/');
  assert.equal(data.history[0].title, 'Docs atualizado');
  assert.equal(data.history[0].visitedAt, '2025-05-03T12:00:00.000Z');
  assert.equal(data.history[1].url, 'https://news.example/');
});

test('lê favoritos e histórico de um places.sqlite do Firefox', async () => {
  const profile = path.join(tempRoot, 'firefox-profile');
  const placesPath = path.join(profile, 'places.sqlite');
  createFirefoxPlaces(placesPath, {
    bookmarks: [
      { url: 'https://firefox.example/', title: 'Firefox', addedAt: '2025-02-01T00:00:00.000Z' },
      { url: 'https://moz.example/', title: 'Moz', addedAt: '2025-02-02T00:00:00.000Z' },
    ],
    history: [
      { url: 'https://firefox.example/', title: 'Firefox', visitedAt: '2025-03-01T00:00:00.000Z' },
      { url: 'https://visit.example/', title: 'Visita', visitedAt: '2025-03-02T00:00:00.000Z' },
    ],
  });
  const source = {
    id: 'firefox-test', engine: 'firefox', browserId: 'firefox', browserName: 'Mozilla Firefox', profileName: 'Teste',
    profilePath: profile, bookmarksPath: placesPath, historyPath: placesPath, hasBookmarks: true, hasHistory: true,
  };
  const data = await readImportSource(source, { includeBookmarks: true, includeHistory: true });
  assert.deepEqual(data.warnings, []);
  assert.deepEqual(data.bookmarks.map((item) => item.url).sort(), ['https://firefox.example/', 'https://moz.example/']);
  assert.equal(data.bookmarks.find((item) => item.url === 'https://moz.example/').title, 'Moz');
  assert.equal(data.history.length, 2);
  assert.equal(data.history[0].url, 'https://visit.example/');
  assert.equal(data.history[0].visitedAt, '2025-03-02T00:00:00.000Z');
});

test('falha em banco corrompido vira aviso não fatal por tipo de dado', async () => {
  const profile = path.join(tempRoot, 'bad-profile');
  const placesPath = path.join(profile, 'places.sqlite');
  writeFile(placesPath, 'isto não é sqlite');
  const source = {
    id: 'bad-firefox', engine: 'firefox', browserId: 'firefox', browserName: 'Firefox', profileName: 'Ruim',
    profilePath: profile, bookmarksPath: placesPath, historyPath: placesPath, hasBookmarks: true, hasHistory: true,
  };
  const data = await readImportSource(source, { includeBookmarks: true, includeHistory: true });
  assert.equal(data.bookmarks.length, 0);
  assert.equal(data.history.length, 0);
  assert.equal(data.warnings.length, 2);
  assert.match(data.warnings[0], /Favoritos:/);
  assert.match(data.warnings[1], /Histórico:/);
});
