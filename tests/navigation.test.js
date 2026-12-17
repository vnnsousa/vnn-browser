import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HOME_URL,
  SETTINGS_URL,
  resolveUserInput,
  normalizeNavigableUrl,
  buildSearchUrl,
  titleForUrl,
  sanitizeFaviconUrl,
  isWebUrl,
  isInternalUrl,
} from '../src/main/navigation.js';

test('normaliza URLs http(s) e páginas internas permitidas', () => {
  assert.equal(normalizeNavigableUrl('https://example.com'), 'https://example.com/');
  assert.equal(normalizeNavigableUrl('http://localhost:3000/a?b=1#c'), 'http://localhost:3000/a?b=1#c');
  assert.equal(normalizeNavigableUrl('vnn://start'), HOME_URL);
  assert.equal(normalizeNavigableUrl('vnn://settings/qualquer?x=1#y'), SETTINGS_URL);
});

test('rejeita esquemas e páginas internas desconhecidas', () => {
  for (const value of [
    'javascript:alert(1)',
    'data:text/html,oi',
    'file:///C:/Windows/win.ini',
    'vnn://start:8080/',
    'vnn://interno/',
    'vnn://user:pass@start/',
    '',
    null,
    123,
  ]) {
    assert.equal(normalizeNavigableUrl(value), null, String(value));
  }
});

test('resolve entrada vazia como página inicial', () => {
  assert.equal(resolveUserInput(''), HOME_URL);
  assert.equal(resolveUserInput('   '), HOME_URL);
  assert.equal(resolveUserInput(null), HOME_URL);
});

test('resolve domínio, localhost e IP como URLs', () => {
  assert.equal(resolveUserInput('example.com'), 'https://example.com/');
  assert.equal(resolveUserInput('www.example.com/abc?x=1'), 'https://www.example.com/abc?x=1');
  assert.equal(resolveUserInput('localhost:3000/teste'), 'http://localhost:3000/teste');
  assert.equal(resolveUserInput('127.0.0.1:8080'), 'http://127.0.0.1:8080/');
  assert.equal(resolveUserInput('https://example.com/a'), 'https://example.com/a');
  assert.equal(resolveUserInput('vnn://settings'), SETTINGS_URL);
});

test('resolve texto livre como busca e nunca como javascript:', () => {
  assert.equal(resolveUserInput('navegador open source'), buildSearchUrl('navegador open source'));
  assert.match(resolveUserInput('navegador open source'), /^https:\/\/duckduckgo\.com\/\?q=/);
  const blocked = resolveUserInput('javascript:alert(1)');
  assert.ok(blocked.startsWith('https://duckduckgo.com/?q='));
  assert.ok(!blocked.startsWith('javascript:'));
  assert.ok(resolveUserInput('usuario@example.com').startsWith('https://duckduckgo.com/?q='));
  assert.ok(resolveUserInput('texto com exemplo.com').startsWith('https://duckduckgo.com/?q='));
});

test('respeita o mecanismo de busca configurado', () => {
  assert.match(resolveUserInput('vnn browser', 'brave'), /^https:\/\/search\.brave\.com\/search\?q=vnn%20browser$/);
  assert.match(resolveUserInput('vnn browser', 'google'), /^https:\/\/www\.google\.com\/search\?q=vnn%20browser$/);
  assert.match(resolveUserInput('vnn browser', 'bing'), /^https:\/\/www\.bing\.com\/search\?q=vnn%20browser$/);
  assert.match(resolveUserInput('vnn browser', 'inexistente'), /^https:\/\/duckduckgo\.com\//);
});

test('títulos e utilidades de URL são consistentes', () => {
  assert.equal(titleForUrl('vnn://start/'), 'Nova guia');
  assert.equal(titleForUrl('vnn://settings/'), 'Configurações');
  assert.equal(titleForUrl('https://www.example.com/a'), 'example.com');
  assert.equal(isWebUrl('https://example.com'), true);
  assert.equal(isWebUrl('vnn://start/'), false);
  assert.equal(isInternalUrl('vnn://start/'), true);
  assert.equal(isInternalUrl('https://example.com'), false);
});

test('sanitiza favicons aceitando apenas imagem segura', () => {
  assert.equal(sanitizeFaviconUrl('https://example.com/icon.png'), 'https://example.com/icon.png');
  assert.equal(sanitizeFaviconUrl('data:image/png;base64,AAAA'), 'data:image/png;base64,AAAA');
  assert.equal(sanitizeFaviconUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeFaviconUrl('file:///etc/passwd'), '');
  assert.equal(sanitizeFaviconUrl('vnn://start/logo.svg'), '');
  assert.equal(sanitizeFaviconUrl(null), '');
});
