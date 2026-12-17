import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { JsonStore } from '../src/main/json-store.js';

let tempDir;

test.beforeEach(() => {
  tempDir = fs.mkdtempSync(path.join(process.cwd(), 'tests', '.tmp-store-'));
});
test.afterEach(() => {
  fs.rmSync(tempDir, { recursive: true, force: true });
});

test('retorna os padrões quando o arquivo ainda não existe', () => {
  const store = new JsonStore(path.join(tempDir, 'state.json'), { defaults: { version: 1, items: [] } });
  assert.deepEqual(store.load(), { version: 1, items: [] });
  assert.equal(fs.existsSync(store.filePath), false);
});

test('salva, recarrega e substitui o arquivo de forma repetida', () => {
  const file = path.join(tempDir, 'nested', 'state.json');
  const store = new JsonStore(file);
  store.save({ version: 1, name: 'Primeiro' });
  assert.deepEqual(store.load(), { version: 1, name: 'Primeiro' });
  store.save({ version: 1, name: 'Segundo', count: 2 });
  assert.deepEqual(store.load(), { version: 1, name: 'Segundo', count: 2 });
  assert.deepEqual(fs.readdirSync(path.dirname(file)), ['state.json']);
});

test('recupera JSON corrompido com backup e padrões', () => {
  const file = path.join(tempDir, 'state.json');
  fs.writeFileSync(file, '{ isto não é json', 'utf8');
  const store = new JsonStore(file, { defaults: { version: 1, recovered: true } });
  assert.deepEqual(store.load(), { version: 1, recovered: true });
  assert.equal(store.lastLoadRecovered, true);
  const backups = fs.readdirSync(tempDir).filter((name) => name.startsWith('state.json.corrupt-'));
  assert.equal(backups.length, 1);
  assert.equal(fs.readFileSync(path.join(tempDir, backups[0]), 'utf8'), '{ isto não é json');
});

test('padrões retornados são cópias independentes', () => {
  const defaults = { version: 1, nested: { value: 1 } };
  const store = new JsonStore(path.join(tempDir, 'missing.json'), { defaults });
  const loaded = store.load();
  loaded.nested.value = 99;
  assert.equal(store.load().nested.value, 1);
  assert.equal(defaults.nested.value, 1);
});
