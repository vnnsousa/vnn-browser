/**
 * End-to-end smoke test que roda *dentro* do Electron:
 *
 *   electron scripts/e2e.mjs
 *
 * Não inicia outro navegador do Node (importante em shells restritos)
 * e driveia o shell real, WebContentsViews e páginas internas.
 */
import { app, BrowserWindow, desktopCapturer } from 'electron';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vnn-e2e-'));
process.env.VNN_USER_DATA = path.join(tempRoot, 'profile');
process.env.VNN_DOWNLOAD_DIR = path.join(tempRoot, 'downloads');
const screenshotOut = process.env.VNN_E2E_SCREENSHOT || '';
const checks = [];
let server;

function assert(condition, message) {
  if (!condition) throw new Error(message);
  checks.push(message);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(check, message, timeout = 15000, interval = 100) {
  const started = Date.now();
  let lastError;
  while (Date.now() - started < timeout) {
    try {
      const result = await check();
      if (result) return result;
    } catch (error) {
      lastError = error;
    }
    await sleep(interval);
  }
  throw new Error(`Timeout aguardando: ${message}${lastError ? ` (${lastError.message})` : ''}`);
}

function startLocalSite() {
  return new Promise((resolve, reject) => {
    server = http.createServer((request, response) => {
      const url = new URL(request.url, 'http://127.0.0.1');
      if (url.pathname === '/article') {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        response.end(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>VNN Article — teste local</title></head><body><h1 id="article-title">Uma página de verdade, sem sair do seu computador.</h1></body></html>`);
      } else {
        response.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        response.end('not found');
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => resolve(`http://127.0.0.1:${server.address().port}`));
  });
}

async function captureWindow(window, outputPath) {
  await sleep(500);
  let source;
  try {
    const mediaId = window.getMediaSourceId();
    const sources = await desktopCapturer.getSources({ types: ['window'], thumbnailSize: { width: 1440, height: 900 } });
    source = sources.find((entry) => entry.id === mediaId) ?? sources.find((entry) => entry.name.includes('VNN Browser'));
  } catch (error) {
    console.warn('desktopCapturer indisponível:', error.message);
  }
  let image = source?.thumbnail;
  if (!image || image.isEmpty()) image = await window.webContents.capturePage();
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, image.toPNG());
  return { width: image.getSize().width, height: image.getSize().height, desktopCapturer: Boolean(source?.thumbnail) };
}

async function run() {
  // O protocolo vnn:// precisa ser registrado antes de o app ficar pronto.
  await import('../src/main/main.js');

  await app.whenReady();
  const window = await waitFor(() => BrowserWindow.getAllWindows()[0], 'janela principal criada');
  const ui = window.webContents;
  await waitFor(async () => {
    if (ui.isDestroyed()) return false;
    return ui.executeJavaScript("Boolean(document.querySelector('#tab-list .tab-item'))");
  }, 'interface renderizada');

  const evalUi = (code) => ui.executeJavaScript(code);
  const getState = () => evalUi('window.vnnUI.getState()');
  const getViews = () => window.contentView.children.filter((child) => child.webContents && !child.webContents.isDestroyed());
  const clickUi = (selector) => evalUi(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error('Elemento ausente: ${selector}'); el.click(); return true; })()`);
  const setUiInput = (selector, value) => evalUi(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error('Input ausente'); el.focus(); el.value = ${JSON.stringify(value)}; el.dispatchEvent(new Event('input', { bubbles: true })); return el.value; })()`);

  const site = await startLocalSite();
  const articleUrl = `${site}/article`;
  console.log('Local test site:', site, 'temp:', tempRoot);

  // 1. Primeira execução: página inicial interna via protocolo vnn://.
  let state = await getState();
  assert(state.tabs.length === 1 && state.tabs.find((tab) => tab.id === state.activeTabId).url === 'vnn://start/', 'estado inicial abre a página inicial interna');
  const startView = await waitFor(() => getViews().find((view) => view.webContents.getURL() === 'vnn://start/'), 'WebContentsView da página inicial');
  await waitFor(async () => !startView.webContents.isLoading() && (await startView.webContents.executeJavaScript("document.querySelectorAll('.shortcut-card').length")) === 6, 'página inicial renderiza seis atalhos');
  checks.push('WebContentsView carrega a página inicial via protocolo vnn://');

  // 2. Criar aba e navegar através da omnibox.
  await clickUi('#btn-new-tab');
  await waitFor(async () => (await getState()).tabs.length === 2, 'nova aba criada');
  await waitFor(() => evalUi("document.activeElement && document.activeElement.id === 'omnibox'"), 'nova aba foca o campo de endereço');
  await setUiInput('#omnibox', articleUrl);
  await evalUi("document.querySelector('#omnibox-form').requestSubmit(); true");
  state = await waitFor(async () => {
    const next = await getState();
    const active = next.tabs.find((tab) => tab.id === next.activeTabId);
    return active.url === articleUrl && active.title === 'VNN Article — teste local' ? next : null;
  }, 'navegação para o site local', 20000);
  assert(state.tabs.length === 2, 'segunda aba permanece junto da primeira');
  const articleView = await waitFor(() => getViews().find((view) => view.webContents.getURL() === articleUrl), 'WebContentsView do artigo');
  assert((await articleView.webContents.executeJavaScript("document.querySelector('#article-title').textContent")).includes('Uma página de verdade'), 'conteúdo remoto é carregado em WebContentsView isolado');
  await waitFor(async () => (await getState()).history.some((entry) => entry.url === articleUrl), 'visita ao site entra no histórico local');
  checks.push('navegação HTTP local em aba WebContentsView');

  // 3. Favorito via estrela e estado de IPC.
  await clickUi('#btn-bookmark');
  await waitFor(async () => (await getState()).bookmarks.length === 1, 'favorito adicionado pela estrela');
  assert(await evalUi("document.querySelector('#btn-bookmark').getAttribute('aria-pressed') === 'true'"), 'estrela reflete favorito ativo');
  checks.push('favorito adicionado pelo shell');

  // 4. Pilha através de diálogo real.
  await clickUi('#btn-new-stack');
  await waitFor(async () => evalUi("Boolean(document.querySelector('#prompt-value'))"), 'diálogo de nova pilha aberto');
  await waitFor(async () => getViews().every((view) => !view.getVisible()), 'WebContentsViews ocultas durante o diálogo');
  checks.push('diálogo modal oculta as WebContentsViews nativas para ficar visível');
  await setUiInput('#prompt-value', 'Leitura');
  await evalUi("document.querySelector('#modal-form').requestSubmit(); true");
  await waitFor(async () => (await getState()).stacks.length === 1, 'pilha criada pelo formulário');
  state = await getState();
  assert(state.stacks[0].name === 'Leitura' && state.tabs.find((tab) => tab.id === state.activeTabId).stackId === state.stacks[0].id, 'aba ativa entra na nova pilha');
  await waitFor(async () => getViews().some((view) => view.getVisible()), 'WebContentsViews reaparecem após o diálogo');

  // 5. Painel lateral mostra o favorito.
  await clickUi('[data-panel="bookmarks"]');
  await waitFor(async () => evalUi("!document.querySelector('#panel-dock').hidden && document.querySelectorAll('#panel-body .panel-row').length === 1"), 'painel de favoritos mostra um item');
  checks.push('painel lateral de favoritos lista o favorito salvo');

  // 6. Paleta de comandos filtra e executa um comando.
  await clickUi('#btn-commands');
  await waitFor(async () => evalUi("Boolean(document.querySelector('#palette-input'))"), 'paleta de comandos aberta');
  await waitFor(async () => getViews().every((view) => !view.getVisible()), 'views ocultas com a paleta aberta');
  await setUiInput('#palette-input', 'Abrir configurações');
  const paletteLabels = await evalUi("Array.from(document.querySelectorAll('.palette-item-label')).map((el) => el.textContent)");
  assert(paletteLabels.some((label) => label === 'Abrir configurações'), 'paleta filtra comandos por texto');
  await evalUi("document.querySelector('#palette-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); true");
  state = await waitFor(async () => {
    const next = await getState();
    return next.tabs.find((tab) => tab.id === next.activeTabId).url === 'vnn://settings/' ? next : null;
  }, 'comando abriu a página de configurações', 20000);
  const settingsView = await waitFor(() => getViews().find((view) => view.webContents.getURL() === 'vnn://settings/'), 'WebContentsView das configurações');
  const themeButtons = await waitFor(async () => settingsView.webContents.executeJavaScript("document.querySelectorAll('[data-theme-option]').length"), 'configurações renderizadas');
  assert(themeButtons === 3, 'página interna de configurações tem três opções de tema');

  // 7. Página interna de configurações altera configurações através da preload bridge.
  await settingsView.webContents.executeJavaScript("document.querySelector('[data-theme-option=\"dark\"]').click(); true");
  await waitFor(async () => (await getState()).settings.theme === 'dark', 'tema escuro salvo via página interna');
  await settingsView.webContents.executeJavaScript("document.querySelector('[data-accent-option=\"#6da9ff\"]').click(); true");
  state = await waitFor(async () => { const next = await getState(); return next.settings.accent === '#6da9ff' ? next : null; }, 'cor de destaque salva via página interna');
  assert(await evalUi("document.documentElement.dataset.theme === 'dark' && getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() === '#6da9ff'"), 'tema e cor são aplicados ao shell imediatamente');
  checks.push('configurações internas atualizam o shell');

  // 8. Visualização dividida: aba de configurações divide o conteúdo com uma irmã.
  await clickUi('#btn-split');
  state = await waitFor(async () => { const next = await getState(); return next.tabs.find((tab) => tab.id === next.activeTabId).tileGroupId ? next : null; }, 'visualização dividida ativada');
  const grouped = state.tabs.filter((tab) => tab.tileGroupId === state.tabs.find((tab) => tab.id === state.activeTabId).tileGroupId);
  assert(grouped.length === 2, 'visualização dividida agrupa exatamente duas abas');
  await waitFor(() => getViews().filter((view) => view.getVisible()).length === 2, 'duas WebContentsViews visíveis na divisão');
  const visibleViews = getViews().filter((view) => view.getVisible());
  assert(visibleViews[0].getBounds().width > 200 && visibleViews[1].getBounds().width > 200, 'cada painel da divisão recebe largura real');
  checks.push('visualização dividida posiciona duas WebContentsViews lado a lado');

  // 9b. Importador real na página de configurações (perfil Vivaldi sintético).
  const inSettings = (code) => settingsView.webContents.executeJavaScript(code);
  await inSettings("document.querySelector('#scan-import').click(); true");
  await waitFor(async () => (await inSettings("document.querySelectorAll('.import-source').length")) === 1, 'importador encontra o perfil Vivaldi sintético', 20000);
  assert((await inSettings("document.querySelector('.import-source').textContent")).includes('Vivaldi'), 'importador lista o navegador e o perfil');
  await inSettings("document.querySelector('#import-select-all').click(); true");
  await waitFor(() => inSettings("!document.querySelector('#run-import').disabled"), 'seleção de perfil habilita a importação');
  await inSettings("document.querySelector('#run-import').click(); true");
  state = await waitFor(async () => {
    const next = await getState();
    return next.bookmarks.some((bookmark) => bookmark.url === 'https://vnn-import.example/') && next.history.some((entry) => entry.url === 'https://vnn-import-history.example/') ? next : null;
  }, 'importador adiciona favorito e histórico do perfil', 25000);
  await waitFor(() => inSettings("Boolean(document.querySelector('.import-result-summary'))"), 'resultado da importação exibido');
  const importResultText = await inSettings("document.querySelector('#import-results').textContent");
  assert(/1 favorito adicionado/.test(importResultText) && /1 registro de histórico/.test(importResultText), 'resultado da importação informa favorito e histórico');
  checks.push('importador real lê favoritos JSON e histórico SQLite do perfil e atualiza os painéis');

  if (screenshotOut) {
    const capture = await captureWindow(window, screenshotOut);
    console.log('Screenshot:', screenshotOut, JSON.stringify(capture));
    assert(fs.statSync(screenshotOut).size > 10000, 'captura de tela do teste foi gravada');
  }

  // 10. Persistência de estado: JSON escrito depois do debounce.
  await sleep(450);
  const stateFile = path.join(process.env.VNN_USER_DATA, 'vnn-state.json');
  await waitFor(() => fs.existsSync(stateFile), 'arquivo de estado persistido');
  const persisted = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  assert(persisted.bookmarks.length >= 1 && persisted.stacks.length === 1, 'favoritos e pilhas persistem em disco');
  assert(persisted.settings.theme === 'dark' && persisted.settings.accent === '#6da9ff', 'preferências persistem em disco');
  assert(persisted.tabs.length === 3, 'sessão de três abas persiste em disco');

  console.log(`E2E PASS — ${checks.length} verificações`);
  const result = { ok: true, checks, tempRoot, site };
  if (process.env.VNN_E2E_RESULT) fs.writeFileSync(process.env.VNN_E2E_RESULT, JSON.stringify(result, null, 2));
  await sleep(150);
}

run()
  .then(() => {
    try { server?.close(); } catch { /* ignore */ }
    app.exit(0);
  })
  .catch((error) => {
    console.error('E2E FAIL:', error.stack || error);
    try { if (process.env.VNN_E2E_RESULT) fs.writeFileSync(process.env.VNN_E2E_RESULT, JSON.stringify({ ok: false, checks, error: String(error.stack || error) }, null, 2)); } catch { /* ignore */ }
    try { server?.close(); } catch { /* ignore */ }
    app.exit(1);
  });
