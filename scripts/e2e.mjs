/**
 * End-to-end smoke test that runs *inside* Electron:
 *
 *   electron scripts/e2e.mjs
 *
 * It avoids spawning a browser from Node (important in restricted CI shells)
 * and drives the real shell UI, WebContentsViews and internal pages.
 */
import { app, BrowserWindow, desktopCapturer } from 'electron';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'vnn-e2e-'));
process.env.VNN_USER_DATA = path.join(tempRoot, 'profile');
process.env.VNN_DOWNLOAD_DIR = path.join(tempRoot, 'downloads');
const screenshotOut = process.env.VNN_E2E_SCREENSHOT || '';
const checks = [];
let server;

// O protocolo vnn:// precisa ser registrado como privilegiado ANTES de o app
// ficar pronto. O aplicativo real faz isso ao carregar main.js como entrypoint;
// este harness precisa importar main.js antes de aguardar app.whenReady().
await import('../src/main/main.js');

function assert(condition, message) {
  if (!condition) throw new Error(message);
  checks.push(message);
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const activeTabOf = (snapshot) => snapshot.tabs.find((tab) => tab.id === snapshot.activeTabId);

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
        response.end(`<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>VNN Article — teste local</title>
          <style>body{margin:0;background:#f7f1f1;color:#2c2025;font-family:Segoe UI,system-ui,sans-serif}main{max-width:720px;margin:0 auto;padding:56px 40px}h1{font-size:36px;line-height:1.08;letter-spacing:-.03em}p{font-size:15px;line-height:1.65;color:#67555d}.pill{display:inline-block;padding:6px 11px;border-radius:99px;background:#ffe0e4;color:#b22c43;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase}code{background:#efe4e5;padding:2px 6px;border-radius:5px}</style></head>
          <body><main><span class="pill">Teste local</span><h1 id="article-title">Uma página de verdade, sem sair do seu computador.</h1>
          <p>Esta página é servida por um servidor HTTP local temporário durante o teste de fumaça do VNN Browser.</p>
          <p>O texto confirma que o conteúdo foi carregado em um <code>WebContentsView</code> isolado do shell da interface.</p></main></body></html>`);
      } else if (url.pathname === '/second') {
        response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        response.end('<!doctype html><html><head><meta charset="utf-8"><title>Segunda página — teste local</title></head><body><h1>Segunda página</h1></body></html>');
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
    source = sources.find((entry) => entry.id === mediaId)
      ?? sources.find((entry) => entry.name.includes('VNN Browser'));
  } catch (error) {
    console.warn('desktopCapturer indisponível:', error.message);
  }
  let image = source?.thumbnail;
  if (!image || image.isEmpty()) {
    image = await window.webContents.capturePage();
  }
  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  fs.writeFileSync(outputPath, image.toPNG());
  return { width: image.getSize().width, height: image.getSize().height, desktopCapturer: Boolean(source?.thumbnail) };
}

async function run() {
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

  // 1. First-run start page and internal protocol.
  let state = await getState();
  assert(state.tabs.length === 1 && activeTabOf(state).url === 'vnn://start/', 'estado inicial abre a página inicial interna');
  const startView = await waitFor(() => getViews().find((view) => view.webContents.getURL() === 'vnn://start/'), 'WebContentsView da página inicial');
  await waitFor(async () => !startView.webContents.isLoading() && (await startView.webContents.executeJavaScript("document.querySelectorAll('.shortcut-card').length")) === 6, 'página inicial renderiza seis atalhos');
  checks.push('WebContentsView carrega a página inicial via protocolo vnn://');

  // 2. Create a tab from the UI and navigate through the omnibox.
  await clickUi('#btn-new-tab');
  await waitFor(async () => (await getState()).tabs.length === 2, 'nova aba criada');
  await waitFor(() => evalUi("document.activeElement && document.activeElement.id === 'omnibox'"), 'nova aba foca o campo de endereço');
  checks.push('nova aba foca o campo de endereço');
  await setUiInput('#omnibox', articleUrl);
  await evalUi("document.querySelector('#omnibox-form').requestSubmit(); true");
  state = await waitFor(async () => {
    const next = await getState();
    const active = activeTabOf(next);
    return active.url === articleUrl && active.title === 'VNN Article — teste local' ? next : null;
  }, 'navegação para o site local', 20000);
  assert(state.tabs.length === 2, 'segunda aba permanece junto da primeira');
  const articleView = await waitFor(() => getViews().find((view) => view.webContents.getURL() === articleUrl), 'WebContentsView do artigo');
  assert((await articleView.webContents.executeJavaScript("document.querySelector('#article-title').textContent")).includes('Uma página de verdade'), 'conteúdo remoto é carregado em WebContentsView isolado');
  await waitFor(async () => (await getState()).history.some((entry) => entry.url === articleUrl), 'visita ao site entra no histórico local');
  checks.push('visita ao site entra no histórico local');

  // 3. Bookmark star and keyboard-equivalent IPC state.
  await clickUi('#btn-bookmark');
  await waitFor(async () => (await getState()).bookmarks.length === 1, 'favorito adicionado pela estrela');
  await waitFor(() => evalUi("document.querySelector('#btn-bookmark').getAttribute('aria-pressed') === 'true'"), 'estrela reflete favorito ativo');
  checks.push('estrela reflete favorito ativo');

  // 4. Stack creation through a real modal dialog.
  await clickUi('#btn-new-stack');
  await waitFor(async () => evalUi("Boolean(document.querySelector('#prompt-value'))"), 'diálogo de nova pilha aberto');
  await waitFor(async () => getViews().every((view) => !view.getVisible()), 'WebContentsViews ocultas durante o diálogo');
  checks.push('diálogo modal oculta as WebContentsViews nativas para ficar visível');
  await setUiInput('#prompt-value', 'Leitura');
  await evalUi("document.querySelector('#modal-form').requestSubmit(); true");
  await waitFor(async () => (await getState()).stacks.length === 1, 'pilha criada pelo formulário');
  state = await getState();
  assert(state.stacks[0].name === 'Leitura' && activeTabOf(state).stackId === state.stacks[0].id, 'aba ativa entra na nova pilha');
  await waitFor(async () => getViews().some((view) => view.getVisible()), 'WebContentsViews reaparecem após o diálogo');

  // 5. Side panel opens and shows the bookmark.
  await clickUi('[data-panel="bookmarks"]');
  await waitFor(async () => evalUi("!document.querySelector('#panel-dock').hidden && document.querySelectorAll('#panel-body .panel-row').length === 1"), 'painel de favoritos mostra um item');
  checks.push('painel lateral de favoritos lista o favorito salvo');

  // 6. Command palette filters and executes a command.
  await clickUi('#btn-commands');
  await waitFor(async () => evalUi("Boolean(document.querySelector('#palette-input'))"), 'paleta de comandos aberta');
  await waitFor(async () => getViews().every((view) => !view.getVisible()), 'views ocultas com a paleta aberta');
  await setUiInput('#palette-input', 'Abrir configurações');
  const paletteLabels = await evalUi("Array.from(document.querySelectorAll('.palette-item-label')).map((el) => el.textContent)");
  assert(paletteLabels.some((label) => label === 'Abrir configurações'), 'paleta filtra comandos por texto');
  await evalUi("document.querySelector('#palette-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })); true");
  state = await waitFor(async () => {
    const next = await getState();
    return activeTabOf(next).url === 'vnn://settings/' ? next : null;
  }, 'comando abriu a página de configurações', 20000);
  const settingsView = await waitFor(() => getViews().find((view) => view.webContents.getURL() === 'vnn://settings/'), 'WebContentsView das configurações');
  const themeButtons = await waitFor(async () => settingsView.webContents.executeJavaScript("document.querySelectorAll('[data-theme-option]').length"), 'configurações renderizadas');
  assert(themeButtons === 3, 'página interna de configurações tem três opções de tema');

  // 7. Internal settings page changes settings through the preload bridge.
  await settingsView.webContents.executeJavaScript("document.querySelector('[data-theme-option=\"dark\"]').click(); true");
  await waitFor(async () => (await getState()).settings.theme === 'dark', 'tema escuro salvo via página interna');
  await settingsView.webContents.executeJavaScript("document.querySelector('[data-accent-option=\"#6da9ff\"]').click(); true");
  state = await waitFor(async () => { const next = await getState(); return next.settings.accent === '#6da9ff' ? next : null; }, 'cor de destaque salva via página interna');
  await waitFor(() => evalUi("document.documentElement.dataset.theme === 'dark' && getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() === '#6da9ff'"), 'tema e cor são aplicados ao shell imediatamente');
  checks.push('tema e cor são aplicados ao shell imediatamente');

  // 8. Split view: active settings tab shares the content area with a sibling.
  await clickUi('#btn-split');
  state = await waitFor(async () => { const next = await getState(); return activeTabOf(next).tileGroupId ? next : null; }, 'visualização dividida ativada');
  const grouped = state.tabs.filter((tab) => tab.tileGroupId === activeTabOf(state).tileGroupId);
  assert(grouped.length === 2, 'visualização dividida agrupa exatamente duas abas');
  await waitFor(() => getViews().filter((view) => view.getVisible()).length === 2, 'duas WebContentsViews visíveis na divisão');
  const visibleViews = getViews().filter((view) => view.getVisible());
  assert(visibleViews[0].getBounds().width > 200 && visibleViews[1].getBounds().width > 200, 'cada painel da divisão recebe largura real');
  checks.push('visualização dividida posiciona duas WebContentsViews lado a lado');

  if (screenshotOut) {
    const capture = await captureWindow(window, screenshotOut);
    console.log('Screenshot:', screenshotOut, JSON.stringify(capture));
    assert(fs.statSync(screenshotOut).size > 10000, 'captura de tela do teste foi gravada');
  }

  // 9. State persistence: JSON written after debounce.
  await sleep(450);
  const stateFile = path.join(process.env.VNN_USER_DATA, 'vnn-state.json');
  await waitFor(() => fs.existsSync(stateFile), 'arquivo de estado persistido');
  const persisted = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
  assert(persisted.bookmarks.length === 1 && persisted.stacks.length === 1, 'favoritos e pilhas persistem em disco');
  assert(persisted.settings.theme === 'dark' && persisted.settings.accent === '#6da9ff', 'preferências persistem em disco');
  assert(persisted.tabs.length === 3, 'sessão de três abas persiste em disco');

  // 10. Workspace creation through the engine command path.
  const workspace = await evalUi("window.vnnUI.command('create-workspace', { name: 'Projetos' })");
  assert(workspace?.name === 'Projetos', 'novo espaço de trabalho criado via IPC autorizado');
  state = await waitFor(async () => { const next = await getState(); return next.workspaces.length === 2 && next.activeWorkspaceId === workspace.id ? next : null; }, 'espaço de trabalho ativado');
  assert(state.tabs.some((tab) => tab.workspaceId === workspace.id), 'novo espaço recebe uma aba inicial');
  await evalUi("window.vnnUI.command('switch-workspace', { id: '" + state.workspaces[0].id + "' })");
  await waitFor(async () => (await getState()).activeWorkspaceId === state.workspaces[0].id, 'troca de volta para o espaço original');
  checks.push('criação e troca de espaços de trabalho funcionam pelo estado central');

  // 11. Run a second screenshot state without split for the README if requested.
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
