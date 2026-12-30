import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const SRC_DIR = fileURLToPath(new URL("../", import.meta.url));

function productionSources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = `${dir}${entry.name}`;
    if (entry.isDirectory()) return productionSources(`${path}/`);
    const isSource = /\.tsx?$/.test(entry.name) && !/\.test[.-]/.test(entry.name);
    return isSource ? [path] : [];
  });
}

export function sourceFilesMatching(pattern: RegExp): string[] {
  return productionSources(SRC_DIR)
    .filter((path) => pattern.test(readFileSync(path, "utf8")))
    .map((path) => path.replace(SRC_DIR, ""))
    .sort();
}
