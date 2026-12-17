#!/usr/bin/env node
/**
 * Publica o VNN Browser em um repositório GitHub existente ou novo.
 *
 *   GITHUB_TOKEN=... node scripts/publish-github.mjs --owner meu-usuario --tags
 *   node scripts/publish-github.mjs --owner meu-usuario --visibility public --tags
 *
 * A credencial é lida de GH_TOKEN, GITHUB_TOKEN, `gh auth token` ou do Git
 * Credential Manager (sem interface). O token nunca é gravado nem impresso.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DESCRIPTION = 'Navegador desktop open source inspirado no Vivaldi, com identidade e código próprios.';
const API = 'https://api.github.com';
const TEST_FILES = [
  'tests/browser-state.test.js',
  'tests/json-store.test.js',
  'tests/main-ipc.test.js',
  'tests/navigation.test.js',
  'tests/renderer-dom.test.js',
];

function usage() {
  console.log(`Uso: node scripts/publish-github.mjs [opções]

Opções:
  --owner <login>          Dono do repositório (descoberto pela API se omitido)
  --repo <nome>            Nome do repositório (padrão: vnn-browser)
  --visibility <modo>      public ou private (padrão: public)
  --skip-checks            Não executar lint e testes antes de publicar
  --tags                   Enviar também as tags (dispara o workflow de release)
  --help                   Mostrar esta ajuda

Credenciais (nesta ordem):
  variável GH_TOKEN; variável GITHUB_TOKEN; \`gh auth token\`;
  Git Credential Manager para github.com.

Exemplos:
  $env:GITHUB_TOKEN = '<token>'    # PowerShell
  node scripts/publish-github.mjs --owner meu-usuario --visibility public --tags

  node scripts/publish-github.mjs --visibility public --tags   # com gh auth login

O token não é gravado no repositório nem em configuração global do Git.`);
}

function fail(message) {
  console.error(message);
  process.exit(1);
}

function parseArgs(argv) {
  const options = { owner: '', repo: 'vnn-browser', visibility: 'public', skipChecks: false, tags: false };
  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--help' || argument === '-h') { usage(); process.exit(0); }
    if (argument === '--skip-checks') { options.skipChecks = true; continue; }
    if (argument === '--tags' || argument === '--push-tags') { options.tags = true; continue; }
    const next = argv[index + 1];
    if (argument === '--owner' && next && !next.startsWith('--')) { options.owner = next; index += 1; continue; }
    if (argument === '--repo' && next && !next.startsWith('--')) { options.repo = next; index += 1; continue; }
    if (argument === '--visibility' && next && !next.startsWith('--')) { options.visibility = next; index += 1; continue; }
    fail(`Opção inválida: ${argument}\nUse --help para ver as opções.`);
  }
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(options.owner) && options.owner) fail('--owner não é um login GitHub válido.');
  if (!/^[A-Za-z0-9._-]+$/.test(options.repo)) fail('--repo contém caracteres inválidos.');
  if (!['public', 'private'].includes(options.visibility)) fail('--visibility deve ser public ou private.');
  return options;
}

function outputOf(result) {
  return String(result.stdout ?? '').trim();
}

function gitEnvironment(extra = {}) {
  return { ...process.env, GIT_TERMINAL_PROMPT: '0', ...extra };
}

function getCredential() {
  if (process.env.GH_TOKEN?.trim()) return { token: process.env.GH_TOKEN.trim(), source: 'GH_TOKEN' };
  if (process.env.GITHUB_TOKEN?.trim()) return { token: process.env.GITHUB_TOKEN.trim(), source: 'GITHUB_TOKEN' };

  try {
    const gh = spawnSync('gh', ['auth', 'token'], { cwd: ROOT, encoding: 'utf8', windowsHide: true, env: gitEnvironment(), timeout: 15000 });
    if (gh.status === 0 && outputOf(gh)) return { token: outputOf(gh).split(/\r?\n/)[0].trim(), source: 'gh auth token' };
  } catch {
    // gh não instalado: tenta o próximo método.
  }

  try {
    const credential = spawnSync('git', ['credential', 'fill'], {
      cwd: ROOT,
      input: 'protocol=https\nhost=github.com\n\n',
      encoding: 'utf8',
      windowsHide: true,
      timeout: 15000,
      env: gitEnvironment({ GCM_INTERACTIVE: 'Never' }),
    });
    if (credential.status === 0) {
      const line = String(credential.stdout ?? '').split(/\r?\n/).find((item) => item.startsWith('password='));
      if (line) {
        const token = line.slice('password='.length).trim();
        if (token) return { token, source: 'Git Credential Manager' };
      }
    }
  } catch {
    // Sem helper ou sem credencial: a mensagem abaixo orienta o usuário.
  }
  return null;
}

async function github(method, apiPath, body = null, { allowNotFound = false } = {}) {
  const headers = {
    Authorization: `Bearer ${globalThis.VNN_PUBLISH_TOKEN}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'vnn-browser-publisher',
  };
  if (body !== null) headers['Content-Type'] = 'application/json';
  let response;
  try {
    response = await fetch(`${API}${apiPath}`, {
      method,
      headers,
      body: body === null ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
  } catch (error) {
    throw new Error(`Não foi possível falar com a API do GitHub: ${error.message}`);
  }
  const text = await response.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* resposta não JSON */ }
  if (allowNotFound && response.status === 404) return null;
  if (!response.ok) {
    const detail = data?.message || text || response.statusText;
    throw new Error(`GitHub API ${method} ${apiPath} falhou (HTTP ${response.status}): ${detail}`);
  }
  return data;
}

function run(command, args, { cwd = ROOT, env = gitEnvironment(), stdio = 'pipe', allowFailure = false } = {}) {
  const result = spawnSync(command, args, { cwd, env, encoding: 'utf8', windowsHide: true, stdio });
  if (result.error) {
    if (allowFailure) return { status: null, stdout: '', stderr: String(result.error.message) };
    throw new Error(`Não foi possível executar ${command}: ${result.error.message}`);
  }
  if (result.status !== 0 && !allowFailure) {
    const detail = String(result.stderr || result.stdout || '').trim();
    throw new Error(`${command} ${args[0] ?? ''} falhou (código ${result.status}): ${detail}`);
  }
  return result;
}

function runChecks() {
  console.log('Executando lint e testes antes de publicar...');
  run(process.execPath, ['scripts/lint.mjs'], { stdio: 'inherit' });
  run(process.execPath, ['--test', '--test-isolation=none', ...TEST_FILES], { stdio: 'inherit' });
}

function originMatches(origin, owner, repo) {
  const escapedOwner = owner.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const escapedRepo = repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`github\\.com[/:]${escapedOwner}/${escapedRepo}(?:\\.git)?/?$`, 'i').test(origin.trim());
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const credential = getCredential();
  if (!credential) {
    fail(`Nenhuma credencial do GitHub encontrada.

Escolha um caminho:
  1. Tenha o GitHub CLI (https://cli.github.com/) autenticado com \`gh auth login\`; ou
  2. Crie um token com permissão para criar repositórios e enviar código e rode:
       $env:GITHUB_TOKEN = '<seu-token>'        # PowerShell
       export GITHUB_TOKEN='<seu-token>'        # bash
       node scripts/publish-github.mjs --owner seu-usuario --visibility public --tags

O token não é gravado no repositório. Nunca cole um token em issues, commits ou capturas.`);
  }
  globalThis.VNN_PUBLISH_TOKEN = credential.token;

  if (!fs.existsSync(path.join(ROOT, '.git'))) {
    run('git', ['init', '-b', 'main']);
  }

  if (!options.skipChecks) runChecks();

  // Valida a credencial e descobre o login antes de tocar em qualquer coisa.
  const me = await github('GET', '/user');
  if (!me?.login) throw new Error('A API do GitHub não retornou o usuário autenticado.');
  const owner = options.owner || me.login;
  if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner)) throw new Error('O login do proprietário é inválido.');
  const repo = options.repo;
  const fullName = `${owner}/${repo}`;
  const isPrivate = options.visibility === 'private';

  console.log(`Destino: https://github.com/${fullName} (${options.visibility}) · credencial via ${credential.source}`);
  let repoInfo = await github('GET', `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, null, { allowNotFound: true });
  let created = false;
  if (!repoInfo) {
    const body = { name: repo, description: DESCRIPTION, private: isPrivate, auto_init: false };
    repoInfo = owner.toLowerCase() === me.login.toLowerCase()
      ? await github('POST', '/user/repos', body)
      : await github('POST', `/orgs/${encodeURIComponent(owner)}/repos`, body);
    created = true;
    console.log(`Repositório criado: ${repoInfo.html_url}`);
  }

  const existing = run('git', ['remote', 'get-url', 'origin'], { allowFailure: true });
  if (existing.status === 0 && outputOf(existing)) {
    if (!originMatches(outputOf(existing), owner, repo)) {
      throw new Error(`O remoto 'origin' já aponta para outro lugar (${outputOf(existing)}). Ajuste-o manualmente antes de publicar.`);
    }
  } else {
    run('git', ['remote', 'add', 'origin', `https://github.com/${fullName}.git`]);
  }

  const branchResult = run('git', ['branch', '--show-current'], { allowFailure: true });
  const branch = outputOf(branchResult);
  if (!branch) throw new Error('O repositório está em HEAD destacado. Troque para uma branch antes de publicar.');

  // O cabeçalho de autorização existe só no ambiente do processo filho do Git;
  // não é escrito em .git/config nem na configuração global.
  const basic = Buffer.from(`x-access-token:${credential.token}`, 'utf8').toString('base64');
  const pushEnv = gitEnvironment({
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader',
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
  });
  // O Git for Windows usa Schannel por padrão. Em sessões restritas o OpenSSL
  // empacotado com o Git funciona onde o Schannel falha ao obter credenciais.
  const sslArgs = process.platform === 'win32' ? ['-c', 'http.sslBackend=openssl'] : [];
  run('git', [...sslArgs, 'push', '-u', 'origin', `HEAD:refs/heads/${branch}`], { env: pushEnv });
  if (options.tags) run('git', [...sslArgs, 'push', 'origin', '--tags'], { env: pushEnv });

  if (created && repoInfo.default_branch && repoInfo.default_branch !== branch) {
    try {
      await github('PATCH', `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`, { default_branch: branch });
    } catch {
      console.warn(`Aviso: branch enviada, mas não foi possível definir '${branch}' como padrão.`);
    }
  }

  console.log(`\nPublicado: https://github.com/${fullName}`);
  if (!options.tags) console.log('Para enviar as tags e disparar o workflow de release: git push origin --tags');
  console.log('Próximos passos: revise About/tópicos e ative Private vulnerability reporting em Security.');
}

main().catch((error) => {
  console.error(`Falha ao publicar: ${error.message}`);
  process.exit(1);
});
