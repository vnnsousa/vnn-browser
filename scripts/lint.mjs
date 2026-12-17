/**
 * Dependency-light static check used by `npm run lint` and CI.
 * Parses every JavaScript file with Acorn and validates every JSON file.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as acorn from 'acorn';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SEARCH_ROOTS = ['src', 'scripts', 'tests'];
const JS_EXTENSIONS = new Set(['.js', '.cjs', '.mjs']);
const SKIP_DIRECTORIES = new Set(['node_modules', '.git', '.rea-tools', '.rea-evidence', '.npm-cache', '.electron-test', 'dist', 'release']);
const errors = [];
let parsedJavaScript = 0;
let parsedJson = 0;

function walk(directory) {
  if (!fs.existsSync(directory)) return;
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (entry.name.startsWith('.tmp-')) continue;
    if (entry.isDirectory()) {
      if (!SKIP_DIRECTORIES.has(entry.name)) walk(path.join(directory, entry.name));
      continue;
    }
    const fullPath = path.join(directory, entry.name);
    if (/\.[cm]?js$/.test(entry.name)) lintJavaScript(fullPath);
    else if (entry.name.endsWith('.json')) lintJson(fullPath);
  }
}

function locationFor(error) {
  if (error.loc) return `${error.loc.line}:${error.loc.column + 1}`;
  return '?';
}

function lintJavaScript(filePath) {
  const relative = path.relative(ROOT, filePath).replaceAll('\\', '/');
  const source = fs.readFileSync(filePath, 'utf8');
  const sourceType = filePath.endsWith('.cjs') ? 'script' : 'module';
  const lines = source.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    if (/^(<{7}|={7}|>{7})(?: |$)/.test(lines[index])) {
      errors.push(`${relative}:${index + 1}: marcador de conflito de merge encontrado`);
    }
    if (/[ \t]+$/.test(lines[index])) {
      errors.push(`${relative}:${index + 1}: espaço em branco no fim da linha`);
    }
  }
  try {
    const ast = acorn.parse(source, {
      ecmaVersion: 'latest',
      sourceType,
      locations: true,
      allowHashBang: true,
      allowReturnOutsideFunction: sourceType === 'script',
    });
    if (!ast) errors.push(`${relative}: parser não retornou AST`);
    parsedJavaScript += 1;
  } catch (error) {
    errors.push(`${relative}:${locationFor(error)}: ${error.message}`);
  }
}

function lintJson(filePath) {
  const relative = path.relative(ROOT, filePath).replaceAll('\\', '/');
  try {
    JSON.parse(fs.readFileSync(filePath, 'utf8'));
    parsedJson += 1;
  } catch (error) {
    errors.push(`${relative}: JSON inválido: ${error.message}`);
  }
}

for (const directory of SEARCH_ROOTS) walk(path.join(ROOT, directory));
for (const file of fs.readdirSync(ROOT)) {
  if (file.endsWith('.json')) lintJson(path.join(ROOT, file));
}

if (errors.length) {
  console.error(`Lint encontrou ${errors.length} problema(s):`);
  for (const error of errors) console.error(`  ${error}`);
  process.exit(1);
}
console.log(`Lint OK — ${parsedJavaScript} arquivos JavaScript e ${parsedJson} arquivos JSON analisados.`);
