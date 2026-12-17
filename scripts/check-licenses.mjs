/**
 * Verificação mínima de licenças de dependências empacotadas no VNN Browser.
 * Apenas lê arquivos existentes em node_modules; não instala nada.
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(process.cwd());
const packages = [
  { name: 'electron', licenseFiles: ['LICENSE', 'LICENSES.chromium.html'] },
  { name: 'acorn', licenseFiles: ['LICENSE'] },
  { name: 'jsdom', licenseFiles: ['LICENSE.txt', 'LICENSE'] },
];

let missing = 0;
for (const { name, licenseFiles } of packages) {
  const base = path.join(ROOT, 'node_modules', name);
  const manifest = JSON.parse(fs.readFileSync(path.join(base, 'package.json'), 'utf8'));
  const found = [];
  const notFound = [];
  for (const file of licenseFiles) {
    const full = path.join(base, file);
    if (fs.existsSync(full)) found.push(full);
    else notFound.push(file);
  }
  console.log(`${manifest.name}@${manifest.version} — ${manifest.license ?? 'não declarado'} — ${found.length}/${licenseFiles.length} aviso(s) encontrado(s)`);
  for (const missingFile of notFound) {
    console.warn(`  aviso não encontrado: ${missingFile}`);
    missing += 1;
  }
}

if (missing) {
  console.error(`${missing} aviso(s) de licença não encontrado(s).`);
  process.exit(1);
}
console.log('Licenças de terceiros encontradas.');
