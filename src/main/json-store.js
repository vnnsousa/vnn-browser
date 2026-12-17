import fs from 'node:fs';
import path from 'node:path';

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

/**
 * Small dependency-free persistence helper. Writes go to a sibling temp file
 * first so a crash cannot leave a half-written state file behind.
 */
export class JsonStore {
  constructor(filePath, { defaults = null } = {}) {
    if (!filePath) throw new Error('JsonStore precisa de um caminho de arquivo.');
    this.filePath = path.resolve(filePath);
    this.defaults = clone(defaults);
    this.lastLoadRecovered = false;
  }

  load() {
    this.lastLoadRecovered = false;
    if (!fs.existsSync(this.filePath)) return clone(this.defaults);

    try {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      return JSON.parse(raw);
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
      this.lastLoadRecovered = true;
      try {
        fs.copyFileSync(this.filePath, `${this.filePath}.corrupt-${Date.now()}`);
      } catch {
        // Recovering with defaults is still preferable if the backup fails.
      }
      return clone(this.defaults);
    }
  }

  save(data) {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');

    try {
      fs.renameSync(tempPath, this.filePath);
    } catch (error) {
      if (!['EEXIST', 'EPERM', 'EACCES'].includes(error?.code)) throw error;

      // Windows antivirus/indexers can briefly lock the destination. Replace
      // its contents from the completed temp file and clean the temp file.
      fs.copyFileSync(tempPath, this.filePath);
      fs.rmSync(tempPath, { force: true });
    }
  }
}
