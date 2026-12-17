/**
 * Build a distributable folder with @electron/packager.
 *
 *   node scripts/package.mjs win32
 *   node scripts/package.mjs linux
 *   node scripts/package.mjs darwin
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { packager } from '@electron/packager';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
const platform = process.argv[2] || process.platform;
const arch = process.argv[3] || (platform === 'darwin' ? 'arm64' : 'x64');
if (!['win32', 'linux', 'darwin'].includes(platform)) {
  console.error(`Plataforma não suportada: ${platform}. Use win32, linux ou darwin.`);
  process.exit(1);
}

const iconFor = {
  win32: path.join(ROOT, 'assets', 'icon.ico'),
  linux: path.join(ROOT, 'assets', 'icon.png'),
  darwin: path.join(ROOT, 'assets', 'icon.icns'),
};
const icon = iconFor[platform];
const IGNORED_TOP_LEVEL = new Set([
  '.git', '.github', '.rea-evidence', '.rea-tools', '.npm-cache', '.electron-test',
  'dist', 'release', 'tests', 'scripts', 'docs', 'node_modules', 'packaging',
]);

const options = {
  dir: ROOT,
  out: path.join(ROOT, 'dist'),
  overwrite: true,
  platform,
  arch,
  name: 'VNN Browser',
  appVersion: pkg.version,
  executableName: 'VNN Browser',
  asar: true,
  prune: true,
  appCopyright: 'Copyright © 2026 VNN Browser Contributors. Projeto independente, inspirado no Vivaldi.',
  ...(fs.existsSync(icon) ? { icon } : {}),
  ignore: (filePath) => {
    const normalized = filePath.replaceAll('\\', '/').replace(/^\/+/, '');
    if (!normalized) return false;
    const top = normalized.split('/')[0];
    if (IGNORED_TOP_LEVEL.has(top) || normalized === 'package-lock.json') return true;
    if (/^(readme|contributing|code_of_conduct|security|changelog)/i.test(normalized)) return true;
    if (/^(license|notice|third_party_notices)(\.|$)/i.test(normalized)) return false;
    return /\.(md|py|ya?ml|lock)$/i.test(normalized) && !normalized.startsWith('docs/');
  },
  ...(platform === 'win32'
    ? {
        win32metadata: {
          CompanyName: 'VNN Browser Contributors',
          FileDescription: 'VNN Browser — navegador pessoal open source',
          ProductName: 'VNN Browser',
          InternalName: 'VNN Browser',
          OriginalFilename: 'VNN Browser.exe',
        },
      }
    : {}),
};

// Allow fully offline builds from an existing Electron ZIP cache. When this
// is absent, @electron/packager downloads and caches the matching runtime.
const cacheRoot = path.join(ROOT, '.npm-cache', 'electron');
if (fs.existsSync(cacheRoot)) {
  const zipName = `electron-v${pkg.devDependencies.electron}-${platform}-${arch}.zip`;
  for (const entry of fs.readdirSync(cacheRoot, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const directory = path.join(cacheRoot, entry.name);
    if (fs.existsSync(path.join(directory, zipName))) {
      options.electronZipDir = directory;
      break;
    }
  }
}
if (process.env.VNN_ELECTRON_ZIP_DIR) options.electronZipDir = path.resolve(process.env.VNN_ELECTRON_ZIP_DIR);

try {
  const outputPaths = await packager(options);
  for (const outputPath of outputPaths) {
    const readmeSource = path.join(ROOT, 'packaging', 'LEIA-ME.txt');
    if (fs.existsSync(readmeSource)) fs.copyFileSync(readmeSource, path.join(outputPath, 'LEIA-ME.txt'));
    console.log(`Pacote criado: ${outputPath}`);
  }
} catch (error) {
  console.error('Falha ao empacotar:', error?.stack || error);
  process.exit(1);
}
