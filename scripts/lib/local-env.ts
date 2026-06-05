import fs from "node:fs/promises";
import path from "node:path";
import { ROOT_DIR, pathExists } from "./common.js";

export type LocalEnvLoadResult = {
  file: string;
  loaded: boolean;
  keys: string[];
};

function unquote(value: string) {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith("\"") && trimmed.endsWith("\"")) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

export async function loadLocalEnv(
  file = path.join(ROOT_DIR, "local.env")
): Promise<LocalEnvLoadResult> {
  if (!(await pathExists(file))) {
    return { file, loaded: false, keys: [] };
  }

  const keys: string[] = [];
  const content = await fs.readFile(file, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) {
      continue;
    }

    const normalized = line.startsWith("export ") ? line.slice(7).trim() : line;
    const equalsIndex = normalized.indexOf("=");
    if (equalsIndex === -1) {
      continue;
    }

    const key = normalized.slice(0, equalsIndex).trim();
    const value = unquote(normalized.slice(equalsIndex + 1));
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) {
      continue;
    }

    keys.push(key);
    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }

  return { file, loaded: true, keys };
}
