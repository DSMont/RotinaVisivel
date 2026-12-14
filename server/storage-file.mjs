// Armazenamento em arquivo JSON local — para desenvolver sem o SharePoint.
import { readFile, writeFile, rename } from "node:fs/promises";

export function createFileStorage(path = process.env.ARQUIVO_DADOS || "./dados.json") {
  return {
    name: "arquivo",
    async load() {
      try {
        return JSON.parse(await readFile(path, "utf8"));
      } catch {
        return null;
      }
    },
    async save(next) {
      await writeFile(`${path}.tmp`, JSON.stringify(next));
      await rename(`${path}.tmp`, path);
      return 1;
    },
  };
}
